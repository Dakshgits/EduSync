const env = require('../config/env');
const { pool } = require('../config/db');
const userModel = require('../models/userModel');
const { hash } = require('../services/authService');

/** Creates a professor account (role ADMIN). Defaults come from ADMIN_* in .env; no-op when the email already exists. */
async function createAdmin({ name = env.admin.name, email = env.admin.email, password = env.admin.password } = {}) {
  if (!password || password.length < 8) throw new Error('A password of 8+ characters is required (set ADMIN_PASSWORD in your .env)');
  if (await userModel.findAuthByEmail(email)) return { created: false, email };
  await userModel.createProfessor({ full_name: name, email, password_hash: await hash(password) });
  return { created: true, email };
}

module.exports = createAdmin;

// npm run seed:admin                       -> creates the ADMIN_* account from .env
// node src/database/createAdmin.js "Dr Rao" rao@college.edu "StrongPass1"   -> creates another professor
if (require.main === module) {
  const [name, email, password] = process.argv.slice(2);
  createAdmin(name ? { name, email, password } : {})
    .then((r) => { console.log(r.created ? `Professor created: ${r.email}` : `Professor already exists: ${r.email}`); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
