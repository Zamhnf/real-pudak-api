require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const path = require('path');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '30kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const heroes = ['guardian','mage','ranger','support','sentinel','strategist','vanguard','healer'];
const ranks = [
  {name:'BRONZE',min:0},{name:'SILVER',min:300},{name:'GOLD',min:700},
  {name:'PLATINUM',min:1300},{name:'DIAMOND',min:2100},
  {name:'MASTER',min:3200},{name:'GRANDMASTER',min:4800}
];
const rankFor = xp => [...ranks].reverse().find(r => xp >= r.min) || ranks[0];
const safeMember = m => ({id:m.id,full_name:m.full_name,division:m.division,email:m.email,hero_id:m.hero_id,role:m.role,xp:m.xp,rank:rankFor(m.xp).name,created_at:m.created_at});
function auth(req,res,next){
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/,'');
  try { req.user=jwt.verify(token,JWT_SECRET); next(); }
  catch { return res.status(401).json({error:'Silakan login kembali.'}); }
}
function admin(req,res,next){ if(req.user.role!=='admin') return res.status(403).json({error:'Akses khusus pengurus.'}); next(); }
function tokenFor(m){ return jwt.sign({id:m.id,role:m.role},JWT_SECRET,{expiresIn:'7d'}); }

async function bootstrapAdmin(){
  const email=(process.env.ADMIN_EMAIL||'').trim().toLowerCase(), password=process.env.ADMIN_PASSWORD||'';
  if(!email || !password || password==='CHANGE_THIS_ADMIN_PASSWORD') return;
  const found=await pool.query('SELECT id FROM members WHERE email=$1',[email]);
  if(!found.rowCount){
    const hash=await bcrypt.hash(password,12);
    await pool.query(`INSERT INTO members(full_name,division,email,password_hash,hero_id,role)
      VALUES('Administrator','Pengurus',$1,$2,'strategist','admin')`,[email,hash]);
    console.log('Bootstrap admin created:',email);
  }
}

app.get('/api/health',async(req,res)=>{
  try{await pool.query('SELECT 1');res.json({ok:true,service:'REAL PUDAK MEMBER ZONE'});}
  catch(e){res.status(503).json({ok:false,error:'Database belum siap.'});}
});

app.post('/api/register',async(req,res)=>{
  try{
    const {full_name,division,email,password}=req.body||{};
    if(!full_name||!division||!email||!password) return res.status(400).json({error:'Semua kolom wajib diisi.'});
    if(String(full_name).trim().length<3||String(full_name).length>120) return res.status(400).json({error:'Nama harus 3–120 karakter.'});
    if(String(password).length<8) return res.status(400).json({error:'Kata sandi minimal 8 karakter.'});
    const validDivisions=['Sekretaris','Bendahara','Agama','Sumber Dana Usaha','Humas - Surat Menyurat','Humas - Pinjaman & Sinoman','Humas - Kesehatan','Perlengkapan','Konsumsi','Acara / Kreatif','Dokumentasi','Keamanan'];
    if(!validDivisions.includes(division)) return res.status(400).json({error:'Divisi tidak valid.'});
    const hash=await bcrypt.hash(password,12), hero=heroes[Math.floor(Math.random()*heroes.length)];
    const result=await pool.query(`INSERT INTO members(full_name,division,email,password_hash,hero_id)
      VALUES($1,$2,$3,$4,$5) RETURNING *`,[String(full_name).trim(),division,String(email).trim().toLowerCase(),hash,hero]);
    const m=result.rows[0]; res.status(201).json({token:tokenFor(m),member:safeMember(m),message:'Pendaftaran berhasil. Selamat bergabung!'});
  }catch(e){if(e.code==='23505')return res.status(409).json({error:'Email sudah terdaftar.'});console.error(e);res.status(500).json({error:'Pendaftaran gagal.'});}
});

app.post('/api/login',async(req,res)=>{
  try{
    const email=String(req.body?.email||'').trim().toLowerCase(),password=String(req.body?.password||'');
    const q=await pool.query('SELECT * FROM members WHERE email=$1',[email]);
    if(!q.rowCount||!await bcrypt.compare(password,q.rows[0].password_hash)) return res.status(401).json({error:'Email atau kata sandi salah.'});
    const m=q.rows[0];res.json({token:tokenFor(m),member:safeMember(m)});
  }catch(e){console.error(e);res.status(500).json({error:'Login gagal.'});}
});

app.get('/api/me',auth,async(req,res)=>{
  const q=await pool.query('SELECT * FROM members WHERE id=$1',[req.user.id]);
  if(!q.rowCount)return res.status(404).json({error:'Akun tidak ditemukan.'});
  res.json({member:safeMember(q.rows[0])});
});

app.get('/api/meetings',async(req,res)=>{
  const q=await pool.query(`SELECT m.*,COUNT(a.id)::int AS attendance_count
    FROM meetings m LEFT JOIN attendance a ON a.meeting_id=m.id
    GROUP BY m.id ORDER BY m.starts_at DESC LIMIT 50`);
  res.json({meetings:q.rows});
});
app.get('/api/meetings/:id',async(req,res)=>{
  const q=await pool.query(`SELECT m.*,COUNT(a.id)::int AS attendance_count
    FROM meetings m LEFT JOIN attendance a ON a.meeting_id=m.id WHERE m.id=$1 GROUP BY m.id`,[req.params.id]);
  if(!q.rowCount)return res.status(404).json({error:'Rapat tidak ditemukan.'});
  res.json({meeting:q.rows[0]});
});
app.post('/api/meetings/:id/attend',auth,async(req,res)=>{
  try{
    const q=await pool.query('SELECT * FROM meetings WHERE id=$1 AND is_open=TRUE',[req.params.id]);
    if(!q.rowCount)return res.status(404).json({error:'Rapat tidak ditemukan atau absensi ditutup.'});
    const result=await pool.query(`INSERT INTO attendance(meeting_id,member_id,xp_awarded)
      VALUES($1,$2,100) ON CONFLICT(meeting_id,member_id) DO NOTHING RETURNING *`,[req.params.id,req.user.id]);
    if(!result.rowCount)return res.status(409).json({error:'Kamu sudah tercatat hadir pada rapat ini.'});
    await pool.query('UPDATE members SET xp=xp+100 WHERE id=$1',[req.user.id]);
    const member=await pool.query('SELECT * FROM members WHERE id=$1',[req.user.id]);
    res.status(201).json({message:'Kehadiran berhasil dicatat. +100 XP!',attendance:result.rows[0],member:safeMember(member.rows[0])});
  }catch(e){console.error(e);res.status(500).json({error:'Absensi gagal.'});}
});
app.get('/api/leaderboard',async(req,res)=>{
  const q=await pool.query(`SELECT id,full_name,division,hero_id,xp,
    (SELECT COUNT(*)::int FROM attendance a WHERE a.member_id=members.id) AS attendance_count
    FROM members WHERE role='member' ORDER BY xp DESC,full_name ASC LIMIT 100`);
  res.json({members:q.rows.map(m=>({...m,rank:rankFor(m.xp).name}))});
});

app.post('/api/admin/meetings',auth,admin,async(req,res)=>{
  const {title,description,agenda,starts_at,ends_at}=req.body||{};
  if(!title||!starts_at)return res.status(400).json({error:'Judul dan waktu rapat wajib diisi.'});
  try{
    const q=await pool.query(`INSERT INTO meetings(title,description,agenda,starts_at,ends_at,created_by)
      VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[title,description||'',agenda||'',starts_at,ends_at||null,req.user.id]);
    res.status(201).json({meeting:q.rows[0]});
  }catch(e){console.error(e);res.status(500).json({error:'Gagal membuat rapat.'});}
});
app.patch('/api/admin/meetings/:id',auth,admin,async(req,res)=>{
  const {is_open}=req.body||{};
  const q=await pool.query('UPDATE meetings SET is_open=$1 WHERE id=$2 RETURNING *',[!!is_open,req.params.id]);
  if(!q.rowCount)return res.status(404).json({error:'Rapat tidak ditemukan.'});
  res.json({meeting:q.rows[0]});
});
app.get('/api/admin/meetings/:id/attendees',auth,admin,async(req,res)=>{
  const q=await pool.query(`SELECT m.full_name,m.division,a.checked_in_at,a.xp_awarded
    FROM attendance a JOIN members m ON m.id=a.member_id WHERE a.meeting_id=$1 ORDER BY a.checked_in_at`,[req.params.id]);
  res.json({attendees:q.rows});
});

app.get('/member', (req,res)=>res.sendFile(path.join(__dirname,'public','member.html')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));

(async()=>{try{await pool.query('SELECT 1');await bootstrapAdmin();app.listen(PORT,()=>console.log(`REAL PUDAK running on ${PORT}`));}
catch(e){console.error('Startup failed. Check DATABASE_URL and schema.sql.',e.message);process.exit(1);}})();
