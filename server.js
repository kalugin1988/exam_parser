const express = require('express');
const multer = require('multer');
const { Pool } = require('pg');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

// Импорт функций парсинга
const {
  parseScanFile,
  parseParticipantsFile,
  parseNewParticipantsFile, // Добавляем эту строку
  parseOOFile,
  createSafeTableName,
  generateParticipantsTableName,
  parseFIO
} = require('./parse');

const app = express();
const PORT = process.env.PORT || 3000;

// Конфигурация PostgreSQL
const dbConfig = {
  host: process.env.PG_HOST || 'localhost',
  port: process.env.PG_PORT || 5432,
  database: process.env.PG_DATABASE || 'scan_service',
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD || 'password',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
};

let pool;

// Инициализация базы данных
async function initializeDatabase() {
  try {
    console.log('🔄 Инициализация базы данных...');
    
    pool = new Pool(dbConfig);
    const client = await pool.connect();
    console.log('✅ Подключение к PostgreSQL установлено');
    console.log(`📊 База данных: ${dbConfig.database}`);
    client.release();
    
  } catch (error) {
    if (error.code === '3D000') {
      console.log('📝 База данных не найдена, создаем...');
      await createDatabase();
    } else {
      console.error('❌ Ошибка подключения к PostgreSQL:', error.message);
      throw error;
    }
  }
}

// Создание базы данных
async function createDatabase() {
  const tempConfig = {
    ...dbConfig,
    database: 'postgres'
  };
  
  const tempPool = new Pool(tempConfig);
  
  try {
    const client = await tempPool.connect();
    console.log(`🔄 Создание базы данных: ${dbConfig.database}`);
    
    const dbExists = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1", 
      [dbConfig.database]
    );
    
    if (dbExists.rows.length === 0) {
      await client.query(`CREATE DATABASE ${dbConfig.database}`);
      console.log(`✅ База данных ${dbConfig.database} создана`);
    }
    
    client.release();
    
    pool = new Pool(dbConfig);
    const testClient = await pool.connect();
    testClient.release();
    console.log('✅ Подключение к новой базе данных установлено');
    
  } catch (error) {
    console.error('❌ Ошибка создания базы данных:', error.message);
    console.log('💡 Создайте базу данных вручную:');
    console.log(`   CREATE DATABASE ${dbConfig.database};`);
    throw error;
  } finally {
    await tempPool.end();
  }
}

// Создаем папки если их нет
if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');
if (!fs.existsSync('public')) fs.mkdirSync('public');

// Настройка multer для загрузки файлов
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'uploads/');
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ storage: storage });

// Middleware
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Middleware для проверки подключения к БД
app.use(async (req, res, next) => {
  if (!pool) {
    try {
      await initializeDatabase();
    } catch (error) {
      return res.status(500).json({ 
        error: 'База данных недоступна. Проверьте настройки подключения.' 
      });
    }
  }
  next();
});

// ==================== DATABASE FUNCTIONS ====================

async function clearTable(tableName) {
  try {
    const result = await pool.query(`DELETE FROM ${tableName}`);
    console.log(`🗑️ Таблица ${tableName} очищена: удалено ${result.rowCount} записей`);
    return result.rowCount;
  } catch (error) {
    console.error(`❌ Ошибка очистки таблицы ${tableName}:`, error.message);
    throw error;
  }
}

async function tableExists(tableName) {
  try {
    const result = await pool.query(
      "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)",
      [tableName]
    );
    return result.rows[0].exists;
  } catch (error) {
    console.error(`❌ Ошибка проверки таблицы ${tableName}:`, error.message);
    return false;
  }
}

async function clearParticipantsDatabase() {
  try {
    const result = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'participants_%'"
    );
    
    const tables = result.rows;
    
    if (tables.length === 0) {
      console.log('ℹ️ Нет таблиц participants для очистки');
      return;
    }

    for (const table of tables) {
      await pool.query(`DROP TABLE IF EXISTS ${table.table_name}`);
      console.log(`🗑️ Удалена таблица: ${table.table_name}`);
    }
    
    console.log(`✅ Удалено таблиц participants: ${tables.length}`);
  } catch (error) {
    console.error('❌ Ошибка очистки базы данных participants:', error.message);
    throw error;
  }
}

// ==================== OO SERVICE FUNCTIONS ====================

async function createOOTable() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS oo (
        id SERIAL PRIMARY KEY,
        code_omsu TEXT,
        code_oo TEXT,
        number_oo TEXT,
        name_oo TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ Таблица OO создана/проверена');
  } catch (error) {
    console.error('❌ Ошибка создания таблицы OO:', error.message);
    throw error;
  }
}

async function clearOOTable() {
  try {
    await pool.query('DELETE FROM oo');
    console.log('🗑️ Таблица OO очищена');
  } catch (error) {
    console.error('❌ Ошибка очистки таблицы OO:', error.message);
    throw error;
  }
}

// ==================== ROUTES ====================

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ==================== SCAN ROUTES ====================

app.get('/scan/load', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'scan_load.html'));
});

app.get('/scan', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'scan.html'));
});

app.post('/scan/load', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не загружен' });
  }

  try {
    const result = await parseScanFile(req.file.path, pool, createSafeTableName, tableExists, clearTable);
    
    try {
      fs.unlinkSync(req.file.path);
      console.log('🗑️ Временный файл удален');
    } catch (error) {
      console.error('❌ Ошибка удаления файла:', error.message);
    }

    res.json(result);

  } catch (error) {
    console.error('❌ Ошибка обработки файла scan:', error.message);
    
    try {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    } catch (e) {
      console.error('Ошибка при удалении временного файла:', e.message);
    }
    
    res.status(500).json({ 
      success: false,
      error: 'Ошибка обработки файла: ' + error.message 
    });
  }
});

// ==================== PARTICIPANTS ROUTES ====================

app.get('/participants/load', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'participants_load.html'));
});

app.get('/participants', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'participants.html'));
});

app.post('/participants/load', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не загружен' });
  }

  try {
    await clearParticipantsDatabase();
    const result = await parseParticipantsFile(req.file.path, pool, generateParticipantsTableName, parseFIO);

    try {
      fs.unlinkSync(req.file.path);
    } catch (e) {
      console.error('Ошибка удаления временного файла:', e.message);
    }

    res.json(result);
  } catch (error) {
    console.error('❌ Ошибка обработки файла participants:', error.message);
    res.status(500).json({ error: 'Ошибка при обработке файла: ' + error.message });
  }
});

// ==================== OO ROUTES ====================

app.get('/oo/load', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'oo_load.html'));
});

app.post('/oo/load', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не загружен' });
  }

  try {
    await createOOTable();
    await clearOOTable();

    const result = await parseOOFile(req.file.path, pool);

    try {
      fs.unlinkSync(req.file.path);
      console.log('🗑️ Временный файл удален');
    } catch (error) {
      console.error('❌ Ошибка удаления файла:', error.message);
    }

    res.json(result);

  } catch (error) {
    console.error('❌ Ошибка обработки файла OO:', error.message);
    
    try {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    } catch (e) {
      console.error('Ошибка при удалении временного файла:', e.message);
    }
    
    res.status(500).json({ 
      success: false,
      error: 'Ошибка обработки файла: ' + error.message 
    });
  }
});

// ==================== API ENDPOINTS ====================

// Scan API
app.get('/scan/api/stats', async (req, res) => {
  try {
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'scan_%'"
    );

    const stats = [];

    for (const table of tables.rows) {
      const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table.table_name}`);
      const lastUpdateResult = await pool.query(`SELECT MAX(created_at) as lastUpdate FROM ${table.table_name}`);
      
      stats.push({
        tableName: table.table_name,
        recordCount: parseInt(countResult.rows[0].count),
        lastUpdate: lastUpdateResult.rows[0].lastupdate || new Date().toISOString()
      });
    }

    stats.sort((a, b) => b.recordCount - a.recordCount);
    res.json({ stats: stats });
  } catch (error) {
    console.error('❌ Ошибка получения статистики scan:', error.message);
    res.status(500).json({ error: 'Ошибка БД: ' + error.message });
  }
});

app.get('/scan/api/data', async (req, res) => {
  const filter = req.query.filter || '';
  const tableFilter = req.query.table || '';

  try {
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'scan_%'"
    );

    const queries = tableFilter ? [tableFilter] : tables.rows.map(t => t.table_name);
    const results = [];

    for (const tableName of queries) {
      const query = `
        SELECT * FROM ${tableName} 
        WHERE participant_number ILIKE $1 OR
              date ILIKE $1 OR
              subject ILIKE $1 OR
              class ILIKE $1 OR
              participant_code ILIKE $1 OR
              scan_status ILIKE $1 OR
              pages_count ILIKE $1 OR
              full_name ILIKE $1 OR
              link ILIKE $1 OR
              last_name ILIKE $1 OR
              first_name ILIKE $1 OR
              middle_name ILIKE $1
        ORDER BY id DESC
        LIMIT 1000
      `;

      const data = await pool.query(query, [`%${filter}%`]);
      
      results.push({
        tableName: tableName,
        data: data.rows
      });
    }

    res.json({ tables: results });
  } catch (error) {
    console.error('❌ Ошибка получения данных scan:', error.message);
    res.status(500).json({ error: 'Ошибка БД: ' + error.message });
  }
});

// Participants API
app.get('/participants/api/tables', async (req, res) => {
  try {
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'participants_%'"
    );

    const tableStats = [];

    for (const table of tables.rows) {
      const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table.table_name}`);
      
      tableStats.push({
        name: table.table_name,
        rowCount: parseInt(countResult.rows[0].count)
      });
    }

    res.json({ tables: tableStats });
  } catch (error) {
    console.error('❌ Ошибка получения списка таблиц participants:', error.message);
    res.status(500).json({ error: error.message });
  }
});
app.get('/participants/new/load', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'participants_new_load.html'));
});

app.post('/participants/new/load', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Файл не загружен' });
  }

  try {
    await clearParticipantsDatabase();
    const result = await parseNewParticipantsFile(req.file.path, pool, generateParticipantsTableName, parseFIO);

    try {
      fs.unlinkSync(req.file.path);
    } catch (e) {
      console.error('Ошибка удаления временного файла:', e.message);
    }

    res.json(result);
  } catch (error) {
    console.error('❌ Ошибка обработки файла нового формата participants:', error.message);
    res.status(500).json({ error: 'Ошибка при обработке файла: ' + error.message });
  }
});
app.get('/participants/api/table/:name', async (req, res) => {
  const tableName = req.params.name;
  const filters = req.query;

  try {
    const tableExists = await pool.query(
      "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1)",
      [tableName]
    );

    if (!tableExists.rows[0].exists) {
      return res.status(404).json({ error: 'Таблица не найдена' });
    }

    let query = `SELECT * FROM ${tableName}`;
    const params = [];
    const conditions = [];

    Object.keys(filters).forEach(key => {
      if (key !== 'limit' && key !== 'offset' && filters[key]) {
        conditions.push(`${key} ILIKE $${conditions.length + 1}`);
        params.push(`%${filters[key]}%`);
      }
    });

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    const limit = parseInt(filters.limit) || 100;
    const offset = parseInt(filters.offset) || 0;
    query += ` LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(limit, offset);

    const data = await pool.query(query, params);

    let countQuery = `SELECT COUNT(*) as total FROM ${tableName}`;
    const countParams = [];

    const countConditions = [];
    Object.keys(filters).forEach(key => {
      if (key !== 'limit' && key !== 'offset' && filters[key]) {
        countConditions.push(`${key} ILIKE $${countConditions.length + 1}`);
        countParams.push(`%${filters[key]}%`);
      }
    });

    if (countConditions.length > 0) {
      countQuery += ' WHERE ' + countConditions.join(' AND ');
    }

    const countResult = await pool.query(countQuery, countParams);

    res.json({
      data: data.rows,
      total: parseInt(countResult.rows[0].total),
      limit: limit,
      offset: offset
    });
  } catch (error) {
    console.error('❌ Ошибка получения данных таблицы participants:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// OO API
app.get('/oo/api/data', async (req, res) => {
  const filter = req.query.filter || '';

  try {
    let query = `SELECT * FROM oo`;
    const params = [];

    if (filter) {
      query += ` WHERE code_omsu ILIKE $1 OR code_oo ILIKE $1 OR number_oo ILIKE $1 OR name_oo ILIKE $1`;
      params.push(`%${filter}%`);
    }

    query += ` ORDER BY name_oo LIMIT 1000`;

    const result = await pool.query(query, params);
    
    res.json({
      success: true,
      data: result.rows,
      total: result.rows.length
    });
  } catch (error) {
    console.error('❌ Ошибка получения данных OO:', error.message);
    res.status(500).json({ 
      success: false,
      error: 'Ошибка БД: ' + error.message 
    });
  }
});

app.get('/oo/api/stats', async (req, res) => {
  try {
    const countResult = await pool.query('SELECT COUNT(*) as count FROM oo');
    const uniqueOOCount = await pool.query('SELECT COUNT(DISTINCT code_oo) as unique_oo FROM oo');
    const uniqueOMSUCount = await pool.query('SELECT COUNT(DISTINCT code_omsu) as unique_omsu FROM oo');

    res.json({
      success: true,
      stats: {
        totalRecords: parseInt(countResult.rows[0].count),
        uniqueOO: parseInt(uniqueOOCount.rows[0].unique_oo),
        uniqueOMSU: parseInt(uniqueOMSUCount.rows[0].unique_omsu)
      }
    });
  } catch (error) {
    console.error('❌ Ошибка получения статистики OO:', error.message);
    res.status(500).json({ 
      success: false,
      error: 'Ошибка БД: ' + error.message 
    });
  }
});

// Общая информация о БД
app.get('/api/db-info', async (req, res) => {
  try {
    const dbInfo = {
      path: 'PostgreSQL',
      exists: true,
      size: 0
    };
    
    const tablesResult = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND (table_name LIKE 'scan_%' OR table_name LIKE 'participants_%')"
    );
    
    dbInfo.tablesCount = tablesResult.rows.length;
    
    const scanTables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'scan_%'"
    );
    
    let scanCount = 0;
    for (const table of scanTables.rows) {
      const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table.table_name}`);
      scanCount += parseInt(countResult.rows[0].count);
    }
    dbInfo.scanRecords = scanCount;
    
    const participantsTables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'participants_%'"
    );
    
    let participantsCount = 0;
    for (const table of participantsTables.rows) {
      const countResult = await pool.query(`SELECT COUNT(*) as count FROM ${table.table_name}`);
      participantsCount += parseInt(countResult.rows[0].count);
    }
    dbInfo.participantsRecords = participantsCount;
    
    res.json(dbInfo);
  } catch (error) {
    console.error('❌ Ошибка получения информации о БД:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Запуск сервера
async function startServer() {
  try {
    await initializeDatabase();
    
    app.listen(PORT, () => {
      console.log(`\n🚀 Сервер запущен на порту ${PORT}`);
      console.log(`📊 Открой в браузере: http://localhost:${PORT}`);
      console.log(`🔍 Scan сервис: http://localhost:${PORT}/scan`);
      console.log(`👥 Participants сервис: http://localhost:${PORT}/participants`);
      console.log(`🏫 OO сервис: http://localhost:${PORT}/oo/load`);
      console.log(`🗄️  База данных: PostgreSQL (${dbConfig.database})`);
    });
  } catch (error) {
    console.error('\n❌ Не удалось запустить сервер:', error.message);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n\n🛑 Получен сигнал завершения...');
  if (pool) {
    await pool.end();
    console.log('✅ Подключение к PostgreSQL закрыто');
  }
  process.exit(0);
});

// Запускаем сервер
startServer();