const bcrypt = require('bcrypt');
const hash = bcrypt.hashSync('Admin123!', 10);
console.log('Hash:', hash);
const match = bcrypt.compareSync('Admin123!', hash);
console.log('Self-match:', match);
const dbHash = '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkfAjkMBcGmO0FsPp8DfGS3V1Xq1q';
const match2 = bcrypt.compareSync('Admin123!', dbHash);
console.log('DB-match:', match2);
