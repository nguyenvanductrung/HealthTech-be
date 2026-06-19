const { Client } = require('pg');
const client = new Client({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: 'postgres',
  database: 'nutriwise',
});

console.log('Connecting to database...');
client.connect()
  .then(() => {
    console.log('Connected successfully!');
    return client.query('SELECT current_database();');
  })
  .then(res => {
    console.log('Database Name:', res.rows[0].current_database);
    return client.end();
  })
  .catch(err => {
    console.error('Connection error:', err);
    process.exit(1);
  });
