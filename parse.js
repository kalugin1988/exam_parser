const xlsx = require('xlsx');
const fs = require('fs');

// ==================== SCAN PARSING ====================

async function parseScanFile(filePath, pool, createSafeTableName, tableExists, clearTable) {
  console.log(`\n📁 Начата обработка файла scan`);
  
  const workbook = xlsx.readFile(filePath);
  const processingResults = [];
  let totalRecords = 0;

  console.log(`📊 Найдено листов: ${workbook.SheetNames.length}`);

  const existingTables = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'scan_%'"
  );

  console.log(`🗃️ Найдено существующих таблиц scan: ${existingTables.rows.length}`);

  for (const sheetName of workbook.SheetNames) {
    console.log(`\n=== Обработка листа scan: "${sheetName}" ===`);
    
    const tableName = createSafeTableName(sheetName);
    console.log(`🗃️ Работаем с таблицей: ${tableName}`);

    const exists = await tableExists(tableName);
    
    if (exists) {
      try {
        await clearTable(tableName);
        console.log(`✅ Таблица ${tableName} очищена`);
      } catch (error) {
        console.error(`❌ Ошибка очистки таблицы ${tableName}:`, error.message);
      }
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${tableName} (
        id SERIAL PRIMARY KEY,
        participant_number TEXT,
        date TEXT,
        subject TEXT,
        class TEXT,
        participant_code TEXT,
        scan_status TEXT,
        pages_count TEXT,
        full_name TEXT,
        link TEXT,
        last_name TEXT,
        first_name TEXT,
        middle_name TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const worksheet = workbook.Sheets[sheetName];
    let jsonData;
    
    try {
      jsonData = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
      console.log(`📝 Найдено ${jsonData.length} строк в листе`);
    } catch (e) {
      console.error(`❌ Ошибка чтения листа ${sheetName}:`, e.message);
      jsonData = [];
    }

    if (jsonData.length <= 1) {
      console.log(`⚠️ Лист "${sheetName}" пустой`);
      processingResults.push({
        sheetName: sheetName,
        tableName: tableName,
        records: 0,
        totalRows: 0,
        status: 'empty'
      });
      continue;
    }

    let sheetRecords = 0;
    let errors = 0;

    for (let i = 1; i < jsonData.length; i++) {
      const row = jsonData[i];
      
      if (row && Array.isArray(row)) {
        const cleanRow = row.map(cell => {
          if (cell === null || cell === undefined) return '';
          return String(cell).trim();
        });

        const participantNumber = cleanRow[0] || '';
        const fullName = cleanRow[7] || '';
        
        if (!participantNumber && !fullName) {
          continue;
        }

        const fioParts = fullName.split(' ').filter(part => part.trim() !== '');

        try {
          await pool.query(
            `INSERT INTO ${tableName} 
              (participant_number, date, subject, class, participant_code, 
               scan_status, pages_count, full_name, link, last_name, first_name, middle_name)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              cleanRow[0] || '',
              cleanRow[1] || '',
              cleanRow[2] || '',
              cleanRow[3] || '',
              cleanRow[4] || '',
              cleanRow[5] || '',
              cleanRow[6] || '',
              cleanRow[7] || '',
              cleanRow[8] || '',
              fioParts[0] || '',
              fioParts[1] || '',
              fioParts[2] || ''
            ]
          );
          sheetRecords++;
          totalRecords++;
        } catch (error) {
          console.error(`❌ Ошибка вставки строки ${i}:`, error.message);
          errors++;
        }
      }
    }

    console.log(`✅ Лист "${sheetName}" обработан: ${sheetRecords} записей, ${errors} ошибок`);

    processingResults.push({
      sheetName: sheetName,
      tableName: tableName,
      records: sheetRecords,
      totalRows: jsonData.length - 1,
      errors: errors,
      status: errors > 0 ? 'with_errors' : 'success'
    });
  }

  console.log(`\n🎉 Обработка scan завершена!`);
  console.log(`📊 Итого: ${processingResults.length} листов, ${totalRecords} записей`);

  return {
    success: true,
    processedSheets: processingResults.length,
    totalRecords: totalRecords,
    results: processingResults,
    message: `Данные успешно обновлены. Загружено ${totalRecords} записей из ${processingResults.length} листов.`
  };
}

// ==================== PARTICIPANTS PARSING ====================

async function parseParticipantsFile(filePath, pool, generateParticipantsTableName, parseFIO) {
  console.log(`\n📁 Начата обработка файла participants`);
  
  const workbook = xlsx.readFile(filePath);
  const sheetNames = workbook.SheetNames;

  const results = [];

  for (const sheetName of sheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
    
    if (data.length < 2) {
      results.push({
        sheetName: sheetName,
        tableName: null,
        rowCount: 0,
        error: 'Лист пустой или содержит только заголовки'
      });
      continue;
    }

    const headers = data[0];
    const tableName = generateParticipantsTableName(sheetName);
    
    try {
      await createParticipantsTableForSheet(tableName, sheetName, pool);
      const rowCount = await insertParticipantsDataIntoTable(tableName, sheetName, data, headers, pool, parseFIO);
      
      results.push({
        sheetName: sheetName,
        tableName: tableName,
        rowCount: rowCount
      });
    } catch (error) {
      console.error(`❌ Ошибка обработки листа ${sheetName}:`, error.message);
      results.push({
        sheetName: sheetName,
        tableName: tableName,
        rowCount: 0,
        error: error.message
      });
    }
  }

  console.log(`\n🎉 Обработка participants завершена!`);
  
  return {
    message: 'Файл успешно обработан',
    sheets: results
  };
}

async function createParticipantsTableForSheet(tableName, sheetName, pool) {
  let createTableQuery;
  
  if (sheetName === 'Учащиеся (МЭ)') {
    createTableQuery = `
      CREATE TABLE IF NOT EXISTS ${tableName} (
        id SERIAL PRIMARY KEY,
        number TEXT,
        surname TEXT,
        name TEXT,
        patronymic TEXT,
        gender TEXT,
        birth_date TEXT,
        doc_type TEXT,
        doc_series TEXT,
        doc_number TEXT,
        snils TEXT,
        ovz TEXT,
        school_code TEXT,
        school_name TEXT,
        parallel TEXT,
        letter TEXT,
        subgroup TEXT,
        ate TEXT,
        platform TEXT,
        assignments TEXT
      )
    `;
  } else {
    createTableQuery = `
      CREATE TABLE IF NOT EXISTS ${tableName} (
        id SERIAL PRIMARY KEY,
        number TEXT,
        fio TEXT,
        surname TEXT,
        name TEXT,
        patronymic TEXT,
        school_code TEXT,
        class TEXT,
        letter TEXT,
        subject TEXT,
        parallel TEXT,
        platform TEXT
      )
    `;
  }

  await pool.query(createTableQuery);
  console.log(`✅ Таблица participants создана: ${tableName}`);
}

async function insertParticipantsDataIntoTable(tableName, sheetName, data, headers, pool, parseFIO) {
  let insertedRows = 0;

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row || row.length === 0 || row.every(cell => cell === '' || cell === null)) continue;

    try {
      const rowData = prepareParticipantsRowData(row, headers, sheetName, parseFIO);
      
      if (sheetName === 'Учащиеся (МЭ)') {
        await pool.query(
          `INSERT INTO ${tableName} (
            number, surname, name, patronymic, gender, birth_date, 
            doc_type, doc_series, doc_number, snils, ovz, school_code, 
            school_name, parallel, letter, subgroup, ate, platform, assignments
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
          rowData
        );
      } else {
        await pool.query(
          `INSERT INTO ${tableName} (
            number, fio, surname, name, patronymic, school_code, 
            class, letter, subject, parallel, platform
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          rowData
        );
      }
      insertedRows++;
    } catch (error) {
      console.error(`❌ Ошибка вставки данных в ${tableName}:`, error.message);
    }
  }

  console.log(`✅ Таблица ${tableName}: вставлено ${insertedRows} строк`);
  return insertedRows;
}

function prepareParticipantsRowData(row, headers, sheetName, parseFIO) {
  const rowData = Array(headers.length).fill('');
  
  for (let j = 0; j < headers.length && j < row.length; j++) {
    rowData[j] = row[j] || '';
  }

  if (sheetName === 'Учащиеся (МЭ)') {
    return [
      rowData[0] || '',
      rowData[1] || '',
      rowData[2] || '',
      rowData[3] || '',
      rowData[4] || '',
      rowData[5] || '',
      rowData[6] || '',
      rowData[7] || '',
      rowData[8] || '',
      rowData[9] || '',
      rowData[10] || '',
      rowData[11] || '',
      rowData[12] || '',
      rowData[13] || '',
      rowData[14] || '',
      rowData[15] || '',
      rowData[16] || '',
      rowData[17] || '',
      rowData[18] || ''
    ];
  } else {
    const fio = rowData[1] || '';
    const fioParts = parseFIO(fio);
    
    return [
      rowData[0] || '',
      fio,
      fioParts.surname,
      fioParts.name,
      fioParts.patronymic,
      rowData[2] || '',
      rowData[3] || '',
      rowData[4] || '',
      rowData[5] || '',
      rowData[6] || '',
      rowData[7] || ''
    ];
  }
}
async function parseNewParticipantsFile(filePath, pool, generateParticipantsTableName, parseFIO) {
  console.log(`\n📁 Начата обработка файла нового формата participants`);
  
  const workbook = xlsx.readFile(filePath);
  const sheetNames = workbook.SheetNames;

  const results = [];

  for (const sheetName of sheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
    
    if (data.length < 2) {
      results.push({
        sheetName: sheetName,
        tableName: null,
        rowCount: 0,
        error: 'Лист пустой или содержит только заголовки'
      });
      continue;
    }

    const headers = data[0];
    const tableName = generateParticipantsTableName(sheetName);
    
    try {
      await createNewParticipantsTableForSheet(tableName, pool);
      const rowCount = await insertNewParticipantsDataIntoTable(tableName, sheetName, data, headers, pool);
      
      results.push({
        sheetName: sheetName,
        tableName: tableName,
        rowCount: rowCount
      });
    } catch (error) {
      console.error(`❌ Ошибка обработки листа ${sheetName}:`, error.message);
      results.push({
        sheetName: sheetName,
        tableName: tableName,
        rowCount: 0,
        error: error.message
      });
    }
  }

  console.log(`\n🎉 Обработка нового формата participants завершена!`);
  
  return {
    message: 'Файл нового формата успешно обработан',
    sheets: results
  };
}

async function createNewParticipantsTableForSheet(tableName, pool) {
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS ${tableName} (
      id SERIAL PRIMARY KEY,
      platform TEXT,        -- Код места проведения
      subject TEXT,         -- Предмет
      school_code TEXT,     -- Код ОО
      class TEXT,           -- Класс
      parallel TEXT,        -- Класс (для parallel)
      letter TEXT,          -- 0 (буква класса)
      surname TEXT,         -- Фамилия
      name TEXT,            -- Имя
      patronymic TEXT,      -- Отчество
      fio TEXT,             -- Полное ФИО (собранное)
      work_code TEXT,       -- Код работы
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `;

  await pool.query(createTableQuery);
  console.log(`✅ Таблица нового формата создана: ${tableName}`);
}

async function insertNewParticipantsDataIntoTable(tableName, sheetName, data, headers, pool) {
  let insertedRows = 0;

  // Определяем индексы столбцов по заголовкам
  const headerMap = mapHeadersToIndexes(headers);

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row || row.length === 0 || row.every(cell => cell === '' || cell === null)) continue;

    try {
      const rowData = prepareNewParticipantsRowData(row, headerMap);
      
      if (rowData.surname || rowData.name) { // Проверяем, что есть хотя бы фамилия или имя
        await pool.query(
          `INSERT INTO ${tableName} (
            platform, subject, school_code, class, parallel, letter, 
            surname, name, patronymic, fio, work_code
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            rowData.platform,
            rowData.subject,
            rowData.school_code,
            rowData.class,
            rowData.parallel,
            rowData.letter,
            rowData.surname,
            rowData.name,
            rowData.patronymic,
            rowData.fio,
            rowData.work_code
          ]
        );
        insertedRows++;
      }
    } catch (error) {
      console.error(`❌ Ошибка вставки данных в ${tableName}:`, error.message);
    }
  }

  console.log(`✅ Таблица ${tableName}: вставлено ${insertedRows} строк`);
  return insertedRows;
}

function mapHeadersToIndexes(headers) {
  const headerMap = {};
  
  headers.forEach((header, index) => {
    const headerLower = String(header).toLowerCase().trim();
    
    if (headerLower.includes('код места проведения') || headerLower.includes('platform')) {
      headerMap.platform = index;
    } else if (headerLower.includes('предмет') || headerLower.includes('subject')) {
      headerMap.subject = index;
    } else if (headerLower.includes('код оо') || headerLower.includes('school_code')) {
      headerMap.school_code = index;
    } else if (headerLower.includes('класс') && !headerLower.includes('буква')) {
      headerMap.class = index;
    } else if (headerLower === '0' || headerLower.includes('буква') || headerLower.includes('letter')) {
      headerMap.letter = index;
    } else if (headerLower.includes('код работы') || headerLower.includes('work_code')) {
      headerMap.work_code = index;
    } else if (headerLower.includes('фамилия') || headerLower.includes('surname')) {
      headerMap.surname = index;
    } else if (headerLower.includes('имя') || headerLower.includes('name')) {
      headerMap.name = index;
    } else if (headerLower.includes('отчество') || headerLower.includes('patronymic')) {
      headerMap.patronymic = index;
    }
    // Поле "Этап", "Дата", "ОО (краткое наименование)" - пропускаем
  });
  
  return headerMap;
}

function prepareNewParticipantsRowData(row, headerMap) {
  const getValue = (field) => {
    const index = headerMap[field];
    return (index !== undefined && row[index] !== undefined) ? String(row[index] || '').trim() : '';
  };

  const surname = getValue('surname');
  const name = getValue('name');
  const patronymic = getValue('patronymic');
  
  // Собираем полное ФИО
  const fio = [surname, name, patronymic].filter(part => part).join(' ');

  // Для класса используем одно значение и для class и для parallel
  const classValue = getValue('class');

  return {
    platform: getValue('platform'),
    subject: getValue('subject'),
    school_code: getValue('school_code'),
    class: classValue,
    parallel: classValue, // Дублируем класс в parallel
    letter: getValue('letter'),
    surname: surname,
    name: name,
    patronymic: patronymic,
    fio: fio,
    work_code: getValue('work_code')
  };
}
// ==================== OO PARSING ====================

async function parseOOFile(filePath, pool) {
  console.log(`\n📁 Начата обработка файла OO`);
  
  const workbook = xlsx.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  console.log(`📊 Обрабатываем лист: "${sheetName}"`);

  const worksheet = workbook.Sheets[sheetName];
  const jsonData = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
  
  console.log(`📝 Найдено ${jsonData.length} строк в листе`);

  if (jsonData.length <= 1) {
    throw new Error('Лист пустой или содержит только заголовки');
  }

  let processedRecords = 0;
  let errorRecords = 0;

  for (let i = 1; i < jsonData.length; i++) {
    const row = jsonData[i];
    
    if (row && Array.isArray(row)) {
      const codeOMSU = String(row[0] || '').trim();
      const codeOO = String(row[1] || '').trim();
      const numberOO = String(row[2] || '').trim();
      const nameOO = String(row[3] || '').trim();

      if (!codeOMSU && !codeOO && !numberOO && !nameOO) {
        continue;
      }

      try {
        await pool.query(
          `INSERT INTO oo (code_omsu, code_oo, number_oo, name_oo) 
           VALUES ($1, $2, $3, $4)`,
          [codeOMSU, codeOO, numberOO, nameOO]
        );
        processedRecords++;
      } catch (error) {
        console.error(`❌ Ошибка вставки строки ${i}:`, error.message);
        errorRecords++;
      }
    }
  }

  console.log(`\n🎉 Обработка OO завершена!`);
  console.log(`📊 Итого: ${processedRecords} записей добавлено, ${errorRecords} ошибок`);

  return {
    success: true,
    processedRecords: processedRecords,
    errorRecords: errorRecords,
    message: `Данные успешно загружены. Обработано ${processedRecords} записей, ${errorRecords} ошибок.`
  };
}

// ==================== UTILITY FUNCTIONS ====================

function createSafeTableName(sheetName) {
  let safeName = sheetName.replace(/[^a-zA-Z0-9а-яА-Я_]/g, '_');
  safeName = safeName.replace(/_+/g, '_');
  safeName = safeName.replace(/^_+|_+$/g, '');
  if (!safeName) {
    safeName = 'default_sheet';
  }
  safeName = safeName.substring(0, 50);
  return `scan_${safeName}`;
}

function generateParticipantsTableName(sheetName) {
  let cleanName = sheetName
    .replace(/[^a-zA-Z0-9а-яА-Я]/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 30);
  return `participants_${cleanName}`;
}

function parseFIO(fio) {
  if (!fio || typeof fio !== 'string') {
    return { surname: '', name: '', patronymic: '' };
  }

  const parts = fio.trim().split(/\s+/);
  
  if (parts.length >= 3) {
    // Все части после имени объединяем в отчество
    return {
      surname: parts[0],
      name: parts[1],
      patronymic: parts.slice(2).join(' ') // Объединяем все оставшиеся части
    };
  } else if (parts.length === 2) {
    return {
      surname: parts[0],
      name: parts[1],
      patronymic: ''
    };
  } else {
    return {
      surname: fio,
      name: '',
      patronymic: ''
    };
  }
}

module.exports = {
  parseScanFile,
  parseParticipantsFile,
  parseNewParticipantsFile, // Добавляем новую функцию
  parseOOFile,
  createSafeTableName,
  generateParticipantsTableName,
  parseFIO
};