import app from './app';
import dotenv from 'dotenv';

dotenv.config();

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`⚡ SIMKUE Backend Server running on http://localhost:${PORT}`);
  console.log(`🐘 Connected to Neon PostgreSQL database`);
});
