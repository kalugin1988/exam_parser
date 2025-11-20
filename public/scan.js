let currentTables = [];

// Загрузка данных при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    loadStats();
    loadData();
});

// Обработка формы фильтрации
document.getElementById('filterForm').addEventListener('submit', function(e) {
    e.preventDefault();
    loadData();
});

// Загрузка статистики
async function loadStats() {
    const statsLoading = document.getElementById('statsLoading');
    const statsContent = document.getElementById('statsContent');
    const statsContainer = document.getElementById('statsContainer');
    
    try {
        const response = await fetch('/scan/api/stats');
        const data = await response.json();
        
        if (data.stats && data.stats.length > 0) {
            displayStats(data.stats);
            statsLoading.classList.add('hidden');
            statsContent.classList.remove('hidden');
        } else {
            statsContainer.innerHTML = '<p>Нет данных для отображения статистики.</p>';
        }
    } catch (error) {
        console.error('Ошибка загрузки статистики:', error);
        statsLoading.innerHTML = '<div class="alert alert-error">❌ Ошибка загрузки статистики</div>';
    }
}

// Отображение статистики
function displayStats(stats) {
    const statsGrid = document.querySelector('.stats-grid');
    
    let totalRecords = 0;
    let totalTables = stats.length;
    
    stats.forEach(tableStat => {
        totalRecords += tableStat.recordCount;
        
        const statCard = document.createElement('div');
        statCard.className = 'stat-card';
        statCard.style.cssText = `
            background: white;
            padding: 20px;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            border-left: 4px solid #3498db;
        `;
        
        statCard.innerHTML = `
            <div style="font-weight: bold; margin-bottom: 10px; color: #2c3e50;">${tableStat.tableName}</div>
            <div style="font-size: 1.5em; font-weight: bold; color: #27ae60;">${tableStat.recordCount}</div>
            <div style="font-size: 0.9em; color: #7f8c8d;">записей</div>
            <div style="margin-top: 10px; font-size: 0.8em; color: #95a5a6;">
                Обновлено: ${new Date(tableStat.lastUpdate).toLocaleDateString()}
            </div>
        `;
        
        statsGrid.appendChild(statCard);
    });
    
    // Добавляем общую статистику
    const totalCard = document.createElement('div');
    totalCard.className = 'stat-card';
    totalCard.style.cssText = `
        background: linear-gradient(135deg, #667eea, #764ba2);
        padding: 20px;
        border-radius: 10px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        color: white;
        grid-column: 1 / -1;
    `;
    
    totalCard.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 10px;">📊 Общая статистика</div>
        <div style="display: flex; justify-content: space-around; text-align: center;">
            <div>
                <div style="font-size: 2em; font-weight: bold;">${totalTables}</div>
                <div style="font-size: 0.9em;">таблиц</div>
            </div>
            <div>
                <div style="font-size: 2em; font-weight: bold;">${totalRecords}</div>
                <div style="font-size: 0.9em;">записей</div>
            </div>
        </div>
    `;
    
    statsGrid.appendChild(totalCard);
}

// Загрузка данных
async function loadData() {
    const loading = document.getElementById('loading');
    const dataContainer = document.getElementById('dataContainer');
    const filter = document.getElementById('filterInput').value;
    const table = document.getElementById('tableSelect').value;
    
    loading.classList.remove('hidden');
    dataContainer.innerHTML = '';
    
    try {
        const response = await fetch(`/scan/api/data?filter=${encodeURIComponent(filter)}&table=${encodeURIComponent(table)}`);
        const data = await response.json();
        
        if (data.tables && data.tables.length > 0) {
            displayData(data.tables);
            updateTableSelect(data.tables);
        } else {
            dataContainer.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <div style="font-size: 3em; margin-bottom: 20px;">📭</div>
                    <h3>Нет данных для отображения</h3>
                    <p>Загрузите файл через страницу <a href="/scan/load">загрузки</a></p>
                </div>
            `;
        }
    } catch (error) {
        dataContainer.innerHTML = `<div class="alert alert-error">❌ Ошибка загрузки данных: ${error.message}</div>`;
    } finally {
        loading.classList.add('hidden');
    }
}

// Обновление выпадающего списка таблиц
function updateTableSelect(tables) {
    const tableSelect = document.getElementById('tableSelect');
    const currentValue = tableSelect.value;
    
    currentTables = tables.map(t => t.tableName);
    
    tableSelect.innerHTML = '<option value="">Все таблицы</option>';
    tables.forEach(table => {
        const option = document.createElement('option');
        option.value = table.tableName;
        option.textContent = `${table.tableName} (${table.data.length} зап.)`;
        tableSelect.appendChild(option);
    });
    
    if (currentTables.includes(currentValue)) {
        tableSelect.value = currentValue;
    }
}

// Отображение данных
function displayData(tables) {
    const dataContainer = document.getElementById('dataContainer');
    dataContainer.innerHTML = '';
    
    tables.forEach(tableData => {
        if (tableData.data.length === 0) return;
        
        const tableSection = document.createElement('div');
        tableSection.style.marginBottom = '40px';
        
        tableSection.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                <h2>📊 ${tableData.tableName}</h2>
                <span style="background: #3498db; color: white; padding: 5px 10px; border-radius: 15px; font-size: 0.9em;">
                    ${tableData.data.length} записей
                </span>
            </div>
            <div class="table-container">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>№</th>
                            <th>Дата</th>
                            <th>Предмет</th>
                            <th>Класс</th>
                            <th>Код участника</th>
                            <th>Наличие скана</th>
                            <th>Страниц</th>
                            <th>ФИО</th>
                            <th>Ссылка</th>
                            <th>Фамилия</th>
                            <th>Имя</th>
                            <th>Отчество</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableData.data.map(row => `
                            <tr>
                                <td>${escapeHtml(row.participant_number || '')}</td>
                                <td>${escapeHtml(row.date || '')}</td>
                                <td>${escapeHtml(row.subject || '')}</td>
                                <td>${escapeHtml(row.class || '')}</td>
                                <td>${escapeHtml(row.participant_code || '')}</td>
                                <td>${escapeHtml(row.scan_status || '')}</td>
                                <td>${escapeHtml(row.pages_count || '')}</td>
                                <td>${escapeHtml(row.full_name || '')}</td>
                                <td>${row.link ? `<a href="${escapeHtml(row.link)}" target="_blank" style="color: #3498db;">🔗 ссылка</a>` : ''}</td>
                                <td>${escapeHtml(row.last_name || '')}</td>
                                <td>${escapeHtml(row.first_name || '')}</td>
                                <td>${escapeHtml(row.middle_name || '')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
        dataContainer.appendChild(tableSection);
    });
}

// Экранирование HTML
function escapeHtml(unsafe) {
    return unsafe
        .toString()
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}