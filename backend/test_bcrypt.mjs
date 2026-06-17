import bcrypt from 'bcrypt';
const hash = await bcrypt.hash('Admin123!', 10);
console.log('Hash:', hash);
const match = await bcrypt.compare('Admin123!', hash);
console.log('Self-match:', match);
const match2 = await bcrypt.compare('Admin123!', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkfAjkMBcGmO0FsPp8DfGS3V1Xq1q');
console.log('DB-match:', match2);
