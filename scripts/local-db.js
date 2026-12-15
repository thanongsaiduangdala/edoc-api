const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..');
const env = readEnv(path.join(root, '.env'));
const bin = process.env.PG_BIN || env.PG_BIN || findPgBin();
const dataDir = path.join(root, '.pgdata');
const port = env.DB_PORT || '5432';
const user = env.DB_USER || 'postgres';
const password = env.DB_PASSWORD || '';
const dbName = env.DB_NAME || 'edoc';
const exe = (name) => path.join(bin, process.platform === 'win32' ? `${name}.exe` : name);

const cmd = process.argv[2];
if (cmd === 'init') init();
else if (cmd === 'start') start();
else if (cmd === 'stop') run('pg_ctl', ['-D', dataDir, 'stop', '-m', 'fast']);
else if (cmd === 'status') run('pg_ctl', ['-D', dataDir, 'status'], true);
else {
  console.log('usage: node scripts/local-db.js init|start|stop|status');
  process.exit(1);
}

function init() {
  if (fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
    console.log(`Cluster already exists in ${dataDir}`);
  } else {
    if (!password) throw new Error('Set DB_PASSWORD in .env first');
    const pwFile = path.join(os.tmpdir(), `edoc-pw-${process.pid}`);
    fs.writeFileSync(pwFile, password, { mode: 0o600 });
    try {
      run('initdb', ['-D', dataDir, '-U', user, '-A', 'scram-sha-256', `--pwfile=${pwFile}`, '-E', 'UTF8', '--locale=C']);
    } finally {
      fs.rmSync(pwFile, { force: true });
    }
  }
  start();
}

function start() {
  const st = spawnSync(exe('pg_ctl'), ['-D', dataDir, 'status'], { encoding: 'utf8' });
  if (st.status !== 0) {
    const r = spawnSync(exe('pg_ctl'), ['-D', dataDir, '-l', path.join(dataDir, 'server.log'), '-o', `-p ${port} -c listen_addresses=localhost`, '-w', 'start'], { stdio: 'ignore' });
    if (r.status !== 0) {
      console.error(`PostgreSQL did not start, see ${path.join(dataDir, 'server.log')}`);
      process.exit(r.status || 1);
    }
    console.log(`PostgreSQL started on localhost:${port}`);
  } else {
    console.log('PostgreSQL is already running');
  }
  ensureDatabase();
}

function ensureDatabase() {
  const opts = { env: { ...process.env, PGPASSWORD: password }, encoding: 'utf8' };
  const q = spawnSync(exe('psql'), ['-h', 'localhost', '-p', port, '-U', user, '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname='${dbName}'`], opts);
  if (q.status !== 0) throw new Error(q.stderr);
  if (q.stdout.trim() === '1') {
    console.log(`Database "${dbName}" is ready on localhost:${port}`);
    return;
  }
  execFileSync(exe('createdb'), ['-h', 'localhost', '-p', port, '-U', user, '-E', 'UTF8', '-T', 'template0', dbName], { ...opts, stdio: 'inherit' });
  console.log(`Created database "${dbName}" on localhost:${port}`);
}

function run(name, args, allowFail = false) {
  const r = spawnSync(exe(name), args, { stdio: 'inherit' });
  if (r.status !== 0 && !allowFail) process.exit(r.status || 1);
}

function findPgBin() {
  const base = 'C:/Program Files/PostgreSQL';
  if (process.platform === 'win32' && fs.existsSync(base)) {
    const versions = fs.readdirSync(base).filter((v) => /^\d+$/.test(v)).sort((a, b) => b - a);
    if (versions.length) return path.join(base, versions[0], 'bin');
  }
  return '';
}

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
