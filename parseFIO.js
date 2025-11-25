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