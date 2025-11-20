let currentTable = null;
let currentFilters = {};
let currentPage = 1;
const itemsPerPage = 100;

// Загрузка информации о базе данных при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    loadDbInfo();
    loadTablesList();
});

function loadDbInfo() {
    fetch('/api/db-info')
        .then(response => response.json())
        .then(data => {
            document.getElementById('dbPath').textContent = data.path;
            document.getElementById('dbSize').textContent = formatFileSize(data.size);
            document.getElementById('dbTables').textContent = data.tablesCount;
            document.getElementById('dbScanRecords').textContent = data.scanRecords || 0;
            document.getElementById('dbParticipantsRecords').textContent = data.participantsRecords || 0;
        })
        .catch(error => {
            console.error('Ошибка загрузки информации о БД:', error);
        });
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function loadTablesList() {
    fetch('/participants/api/tables')
        .then(response => response.json())
        .then(data => {
            displayTablesList(data.tables);
        })
        .catch(error => {
            console.error('Ошибка загрузки списка таблиц:', error);
        });
}

function displayTablesList(tables) {
    const tablesListDiv = document.getElementById('tablesList');
    
    if (tables.length === 0) {
        tablesListDiv.innerHTML = '<p>Нет доступных таблиц участников. Загрузите файл на странице загрузки.</p>';
        return;
    }
    
    let html = '<div class="tables-grid">';
    
    tables.forEach(table => {
        html += `
            <div class="table-card" onclick="loadTableData('${table.name}')">
                <strong>${table.name}</strong><br>
                Записей участников: ${table.rowCount}
            </div>
        `;
    });
    
    html += '</div>';
    tablesListDiv.innerHTML = html;
}

function loadTableData(tableName, page = 1) {
    currentTable = tableName;
    currentPage = page;
    
    const offset = (page - 1) * itemsPerPage;
    
    let url = `/participants/api/table/${tableName}?limit=${itemsPerPage}&offset=${offset}`;
    
    // Добавляем фильтры
    Object.keys(currentFilters).forEach(key => {
        if (currentFilters[key]) {
            url += `&${key}=${encodeURIComponent(currentFilters[key])}`;
        }
    });
    
    fetch(url)
        .then(response => response.json())
        .then(data => {
            displayTableInfo(tableName, data.total);
            displayFilters(data.data[0] || {});
            displayTableData(data.data);
            displayPagination(data.total, page);
        })
        .catch(error => {
            console.error('Ошибка загрузки данных таблицы:', error);
        });
}

function displayTableInfo(tableName, totalRows) {
    const tableInfoDiv = document.getElementById('tableInfo');
    tableInfoDiv.innerHTML = `
        <h3>Таблица: ${tableName}</h3>
        <p>Всего записей участников: ${totalRows}</p>
    `;
}

function displayFilters(firstRow) {
    const filtersDiv = document.getElementById('filters');
    const columns = Object.keys(firstRow).filter(key => key !== 'id');
    
    let html = '<h4>Фильтры участников:</h4>';
    html += '<form class="filter-form" onsubmit="applyFilters(event)">';
    html += '<div class="filter-controls">';
    
    columns.forEach(column => {
        html += `
            <div>
                <input type="text" id="filter_${column}" 
                       value="${currentFilters[column] || ''}" 
                       placeholder="${column}" class="form-control">
            </div>
        `;
    });
    
    html += `
        <div>
            <button type="submit" class="btn btn-primary">Применить фильтры</button>
            <button type="button" class="btn btn-secondary" onclick="clearFilters()">Сбросить</button>
        </div>
    `;
    
    html += '</div></form>';
    filtersDiv.innerHTML = html;
}

function applyFilters(event) {
    event.preventDefault();
    
    const filters = {};
    const inputs = document.querySelectorAll('.filter-form input[type="text"]');
    
    inputs.forEach(input => {
        const column = input.id.replace('filter_', '');
        if (input.value.trim()) {
            filters[column] = input.value.trim();
        }
    });
    
    currentFilters = filters;
    currentPage = 1;
    loadTableData(currentTable, 1);
}

function clearFilters() {
    currentFilters = {};
    currentPage = 1;
    loadTableData(currentTable, 1);
}

function displayTableData(data) {
    const tableDataDiv = document.getElementById('tableData');
    
    if (data.length === 0) {
        tableDataDiv.innerHTML = '<p>Нет данных участников для отображения</p>';
        return;
    }
    
    const columns = Object.keys(data[0]);
    
    let html = '<div class="table-container"><table class="data-table">';
    
    // Заголовок таблицы
    html += '<thead><tr>';
    columns.forEach(column => {
        html += `<th>${column}</th>`;
    });
    html += '</tr></thead>';
    
    // Данные таблицы
    html += '<tbody>';
    data.forEach(row => {
        html += '<tr>';
        columns.forEach(column => {
            html += `<td>${row[column] || ''}</td>`;
        });
        html += '</tr>';
    });
    html += '</tbody></table></div>';
    
    tableDataDiv.innerHTML = html;
}

function displayPagination(totalRows, currentPage) {
    const paginationDiv = document.getElementById('pagination');
    const totalPages = Math.ceil(totalRows / itemsPerPage);
    
    if (totalPages <= 1) {
        paginationDiv.innerHTML = '';
        return;
    }
    
    let html = '<div class="pagination">';
    
    // Кнопка "Назад"
    html += `<button class="btn" onclick="loadTableData('${currentTable}', ${currentPage - 1})" 
                     ${currentPage <= 1 ? 'disabled' : ''}>
                Назад
             </button>`;
    
    // Информация о странице
    html += `<span>Страница ${currentPage} из ${totalPages}</span>`;
    
    // Кнопка "Вперед"
    html += `<button class="btn" onclick="loadTableData('${currentTable}', ${currentPage + 1})" 
                     ${currentPage >= totalPages ? 'disabled' : ''}>
                Вперед
             </button>`;
    
    html += '</div>';
    paginationDiv.innerHTML = html;
}