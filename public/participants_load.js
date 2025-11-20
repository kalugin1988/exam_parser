document.getElementById('uploadForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const fileInput = document.getElementById('fileInput');
    const submitBtn = document.querySelector('button[type="submit"]');
    const messageDiv = document.getElementById('message');
    const resultsDiv = document.getElementById('results');
    
    if (!fileInput.files[0]) {
        showMessage('❌ Пожалуйста, выберите файл', 'error');
        return;
    }
    
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    
    // Показываем загрузку
    showMessage('⏳ Загрузка и обработка файла...', 'success');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Обработка...';
    resultsDiv.innerHTML = '';
    
    try {
        console.log('📤 Начата отправка файла participants...');
        const response = await fetch('/participants/load', {
            method: 'POST',
            body: formData
        });
        
        console.log('📥 Получен ответ от сервера');
        const data = await response.json();
        
        if (data.error) {
            console.error('❌ Ошибка обработки:', data.error);
            showMessage('❌ Ошибка: ' + data.error, 'error');
        } else {
            console.log('✅ Файл успешно обработан', data);
            showMessage('✅ ' + data.message, 'success');
            displayResults(data.sheets);
            // Обновляем информацию о БД после загрузки
            loadDbInfo();
        }
    } catch (error) {
        console.error('❌ Ошибка сети:', error);
        showMessage('❌ Ошибка при загрузке: ' + error.message, 'error');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Загрузить и обработать';
    }
});

function showMessage(text, type) {
    const messageDiv = document.getElementById('message');
    messageDiv.textContent = text;
    messageDiv.className = `message ${type}`;
}

function displayResults(sheets) {
    const resultsDiv = document.getElementById('results');
    
    if (!sheets || sheets.length === 0) {
        resultsDiv.innerHTML = '<p>Нет данных для отображения</p>';
        return;
    }
    
    let html = '<h3>Результаты обработки:</h3>';
    let successCount = 0;
    let errorCount = 0;
    
    sheets.forEach(sheet => {
        if (sheet.error) {
            errorCount++;
            html += `
                <div class="table-card" style="border-left-color: #e74c3c;">
                    <strong>Лист:</strong> ${sheet.sheetName}<br>
                    <strong>Ошибка:</strong> ${sheet.error}<br>
                    <strong>Статус:</strong> Ошибка обработки
                </div>
            `;
        } else {
            successCount++;
            html += `
                <div class="table-card" style="border-left-color: #27ae60;">
                    <strong>Лист:</strong> ${sheet.sheetName}<br>
                    <strong>Таблица:</strong> ${sheet.tableName}<br>
                    <strong>Количество строк:</strong> ${sheet.rowCount}<br>
                    <strong>Статус:</strong> Успешно обработан
                </div>
            `;
        }
    });
    
    html = `<div class="summary">
                <p><strong>Итого:</strong> Успешно: ${successCount}, Ошибок: ${errorCount}</p>
            </div>` + html;
    
    resultsDiv.innerHTML = html;
}

// Загрузка информации о базе данных при загрузке страницы
document.addEventListener('DOMContentLoaded', function() {
    loadDbInfo();
    console.log('participants_load.js загружен');
});

function loadDbInfo() {
    fetch('/api/db-info')
        .then(response => response.json())
        .then(data => {
            document.getElementById('dbPath').textContent = data.path;
            document.getElementById('dbSize').textContent = formatFileSize(data.size);
            document.getElementById('dbTables').textContent = data.tablesCount;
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