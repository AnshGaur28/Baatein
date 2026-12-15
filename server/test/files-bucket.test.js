// The file tests again, with the files in a bucket that the server writes to,
// as on Render with Backblaze B2.
process.env.TEST_FILES_IN_BUCKET = '1';
require('./files.test');
