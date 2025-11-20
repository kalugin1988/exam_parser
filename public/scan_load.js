document.getElementById('uploadForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const fileInput = document.getElementById('fileInput');
    const loading = document.getElementById('loading');
    const result = document.getElementById('result');
    const submitBtn = document.getElementById('submitBtn');
    
    if (!fileInput.files[0]) {
        showResult('❌ Пожалуйста, выберите файл', 'error');
        return;
    }
    
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    
    // Показываем загрузку
    loading.classList.remove('hidden');
    result.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Обработка...';
    
    try {
        console.log('📤 Начата отправка файла...');
        const response = await fetch('/scan/load', {
            method: 'POST',
            body: formData
        });
        
        console.log('📥 Получен ответ от сервера');
        const data = await response.json();
        
        if (data.success) {
            console.log('✅ Файл успешно обработан', data);
            showResult(`
                <div class="alert alert-success">
                    ✅ Файл успешно обработан!
                </div>
                <div style="text-align: center; margin: 20px 0;">
                    <div style="font-size: 1.2em; margin: 10px 0;">
                        📊 Обработано листов: <strong>${data.processedSheets}</strong>
                    </div>
                    <div style="font-size: 1.2em; margin: 10px 0;">
                        📝 Добавлено записей: <strong>${data.totalRecords}</strong>
                    </div>
                </div>
                <div style="margin: 20px 0;">
                    <h3>Детальная статистика:</h3>
                    <div style="max-height: 300px; overflow-y: auto;">
                        ${data.results.map(result => `
                            <div style="display: flex; justify-content: space-between; padding: 8px; border-bottom: 1px solid #eee;">
                                <span>${result.sheetName}</span>
                                <span style="font-weight: bold;">${result.records} записей</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
                <div class="nav-links">
                    <a href="/scan/load" class="nav-link">📁 Загрузить другой файл</a>
                    <a href="/scan" class="nav-link">🔍 Просмотреть данные</a>
                    <a href="/" class="nav-link">🏠 На главную</a>
                </div>
            `, 'success');
        } else {
            console.error('❌ Ошибка обработки:', data.error);
            showResult(`❌ Ошибка: ${data.error}`, 'error');
        }
    } catch (error) {
        console.error('❌ Ошибка сети:', error);
        showResult(`❌ Ошибка сети: ${error.message}`, 'error');
    } finally {
        loading.classList.add('hidden');
        submitBtn.disabled = false;
        submitBtn.textContent = '📤 Загрузить и обработать';
    }
});

function showResult(message, type) {
    const result = document.getElementById('result');
    result.innerHTML = message;
    result.classList.remove('hidden');
}

// Добавим отладочную информацию
console.log('scan_load.js загружен');