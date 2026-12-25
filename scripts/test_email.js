const nodemailer = require('nodemailer');
require('dotenv').config();

const test = async () => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.error('EMAIL_USER and EMAIL_PASS must be set in .env to run test_email.js');
    process.exit(1);
  }
  let transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });

  console.log('Sending test email...');
  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: process.env.EMAIL_USER,
      subject: 'Test Email from Zentrio',
      text: 'This is a test email to verify the SMTP connection.',
      html: '<b>This is a test email to verify the SMTP connection.</b>'
    });
    console.log('✅ Email sent successfully:', info);
  } catch (error) {
    console.error('❌ Error sending email:', error);
  }
};

test();
