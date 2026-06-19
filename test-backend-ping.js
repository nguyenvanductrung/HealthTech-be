console.log('Sending request to backend...');
fetch('http://localhost:3001/foods/search?query=test')
  .then(res => {
    console.log('Status Code:', res.status);
    return res.text();
  })
  .then(text => {
    console.log('Response body:', text);
  })
  .catch(err => {
    console.error('Request failed:', err.message || err);
  });
