const nodemailer = require('nodemailer');
require('dotenv').config();

const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const PUBLIC_DOMAIN = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : (process.env.PUBLIC_URL || APP_URL);

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

let transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  pool: true,
  maxConnections: 3,
  maxMessages: 100,
  auth: {
    user: process.env.EMAIL_USER || 'zentriotechnology3@gmail.com',
    pass: process.env.EMAIL_PASS || ''
  }
});

if (!process.env.VERCEL) {
  transporter.verify((error, success) => {
    if (error) {
      console.warn(`⚠️ [EmailService] SMTP Transporter connection test failed: ${error.message}. (Server will start but emails may not send).`);
    } else {
      console.log('✅ [EmailService] SMTP Transporter ready to dispatch mail.');
    }
  });
}

const ADMIN_EMAIL = process.env.EMAIL_USER || 'zentriotechnology3@gmail.com';
const FROM_SENDER = `"Zentrio Operations" <${ADMIN_EMAIL}>`;

// Core send helper via Gmail SMTP
const sendEmail = async (options) => {
  try {
    const mailOptions = {
      from: FROM_SENDER,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      replyTo: options.replyTo || ADMIN_EMAIL
    };

    const info = await transporter.sendMail(mailOptions);
    console.log(`✅ [EmailService] Email dispatched → ${options.to} | MsgID: ${info.messageId}`);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.warn(`❌ [EmailService] Failed to send to ${options.to}: ${error.message}`);
    return { success: false, error: error.message };
  }
};

// Ultra-Professional Base HTML Wrapper with Dual Gradient branding, Logo Header, and Responsive Cards
const wrapTemplate = (contentTitle, innerHtml, categoryBadge = 'DEVELOPER OPERATIONS') => {
  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${contentTitle}</title>
        <style>
          body {
            margin: 0;
            padding: 0;
            background-color: #080C14;
            color: #F8FAFC;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            -webkit-font-smoothing: antialiased;
          }
          .email-wrapper {
            width: 100%;
            background-color: #080C14;
            padding: 40px 12px;
          }
          .email-container {
            max-width: 620px;
            margin: 0 auto;
            background-color: #0F172A;
            border: 1px solid rgba(99, 102, 241, 0.25);
            border-radius: 20px;
            overflow: hidden;
            box-shadow: 0 20px 50px rgba(0,0,0,0.6);
          }
          .header-gradient {
            background: linear-gradient(135deg, #0B0F19 0%, #111827 50%, #1E1B4B 100%);
            padding: 32px 30px;
            border-bottom: 2px solid #6366F1;
          }
          .header-brand {
            display: inline-flex;
            align-items: center;
            gap: 12px;
            text-decoration: none;
          }
          .header-logo-img {
            width: 44px;
            height: 44px;
            object-fit: contain;
            vertical-align: middle;
          }
          .header-title {
            font-size: 26px;
            font-weight: 900;
            color: #FFFFFF;
            letter-spacing: -0.03em;
            text-transform: uppercase;
            text-decoration: none;
            display: inline-block;
            vertical-align: middle;
          }
          .header-title span {
            color: #6366F1;
            text-shadow: 0 0 12px rgba(99, 102, 241, 0.6);
          }
          .category-pill {
            display: inline-block;
            background: rgba(99, 102, 241, 0.12);
            border: 1px solid rgba(99, 102, 241, 0.3);
            border-radius: 20px;
            padding: 4px 14px;
            font-size: 11px;
            font-weight: 700;
            color: #00DFD8;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            margin-top: 12px;
          }
          .body-content {
            padding: 40px 32px;
          }
          .body-title {
            font-size: 24px;
            font-weight: 800;
            color: #FFFFFF;
            margin-top: 0;
            margin-bottom: 16px;
            letter-spacing: -0.02em;
          }
          .body-text {
            font-size: 15px;
            line-height: 1.65;
            color: #94A3B8;
            margin-bottom: 24px;
          }
          .badge-box {
            background-color: rgba(15, 23, 42, 0.8);
            border: 1px solid rgba(99, 102, 241, 0.25);
            border-radius: 14px;
            padding: 22px;
            margin: 24px 0;
          }
          .badge-label {
            font-size: 11px;
            font-weight: 700;
            color: #6366F1;
            text-transform: uppercase;
            letter-spacing: 0.12em;
            margin-bottom: 6px;
          }
          .badge-value {
            font-size: 16px;
            font-weight: 700;
            color: #FFFFFF;
          }
          .action-btn {
            display: inline-block;
            background: linear-gradient(135deg, #6366F1 0%, #4F46E5 100%);
            color: #FFFFFF !important;
            text-decoration: none;
            padding: 15px 36px;
            border-radius: 12px;
            font-weight: 700;
            font-size: 15px;
            text-align: center;
            box-shadow: 0 6px 20px rgba(99, 102, 241, 0.4);
            margin: 20px 0;
            letter-spacing: 0.02em;
          }
          .footer-section {
            padding: 32px 30px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            background-color: #0B0F19;
            text-align: center;
          }
          .footer-text {
            font-size: 12px;
            color: #64748B;
            line-height: 1.6;
            margin-bottom: 18px;
          }
          .footer-links {
            margin-bottom: 16px;
          }
          .footer-links a {
            color: #6366F1;
            text-decoration: none;
            margin: 0 10px;
            font-size: 13px;
            font-weight: 600;
          }
          .footer-socials {
            display: flex;
            justify-content: center;
            gap: 12px;
            margin-top: 12px;
            flex-wrap: wrap;
          }
          .social-pill {
            display: inline-block;
            padding: 8px 14px;
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 8px;
            color: #CBD5E1;
            text-decoration: none;
            font-size: 12px;
            font-weight: 600;
          }
        </style>
      </head>
      <body>
        <div class="email-wrapper">
          <div class="email-container">
            <!-- Header -->
            <div class="header-gradient" style="text-align: center;">
              <table cellpadding="0" cellspacing="0" width="100%" style="margin: 0 auto;">
                <tr>
                  <td align="center">
                    <a href="${PUBLIC_DOMAIN}" class="header-brand">
                      <img src="${PUBLIC_DOMAIN}/zentrio-mark.png" alt="Zentrio Logo" class="header-logo-img" />
                      <span class="header-title">ZENTRIO</span>
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center">
                    <span class="category-pill">${categoryBadge}</span>
                  </td>
                </tr>
              </table>
            </div>

            <!-- Body Content -->
            <div class="body-content">
              ${innerHtml}
            </div>

            <!-- Footer -->
            <div class="footer-section">
              <div class="footer-links">
                <a href="${PUBLIC_DOMAIN}/#solutions">Blueprints</a>
                <a href="${PUBLIC_DOMAIN}/#pricing">Pricing Tiers</a>
                <a href="${PUBLIC_DOMAIN}/#contact">Team Directory</a>
              </div>
              <div class="footer-text">
                &copy; 2026 Zentrio. All rights reserved.<br>
                Zentrio Tech Park, Cyber City, Phase III, Chennai, Tamil Nadu 600001<br>
                Need assistance? Contact Developer Operations at <a href="mailto:zentriotechnology3@gmail.com" style="color:#6366F1; font-weight:700;">zentriotechnology3@gmail.com</a>.
              </div>
              <div class="footer-socials">
                <a href="https://chat.whatsapp.com/E5S9aCFY4vj0fglz8874Yj" target="_blank" class="social-pill" style="color:#25D366;">💬 WhatsApp</a>
                <a href="https://instagram.com/zentrio3" target="_blank" class="social-pill" style="color:#E1306C;">📸 Instagram</a>
                <a href="https://github.com/Rishi4676/ZENTRIO3" target="_blank" class="social-pill" style="color:#FFFFFF;">🐙 GitHub</a>
                <a href="${PUBLIC_DOMAIN}" target="_blank" class="social-pill" style="color:#0A66C2;">💼 LinkedIn</a>
              </div>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;
};

// 1. Welcome Email
const sendWelcomeEmail = async (to, name, clientData = {}) => {
  const subject = 'Registration Successful — Welcome to Zentrio Client Workspace';
  const text = `Hello ${name},\n\nWelcome to Zentrio! Your corporate client workspace is now active.\nMobile: ${clientData.mobile || 'N/A'}\nClient ID: ${clientData.clientId || to}\nLog in at: ${PUBLIC_DOMAIN}/portal/client-login`;
  
  const innerHtml = `
    <h1 class="body-title">Client Workspace Activated 🚀</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">Welcome to the Zentrio engineering ecosystem! Your corporate client workspace account has been verified and provisioned successfully.</p>
    
    <div class="badge-box">
      <div style="margin-bottom:12px;">
        <div class="badge-label">Account Privilege</div>
        <div class="badge-value" style="color:#00DFD8;">Verified Client Partner Hub Access</div>
      </div>
      <div style="margin-bottom:8px; font-size:14px; color:#CBD5E1;">
        <strong style="color:#6366F1;">Registered Email:</strong> ${escapeHtml(to)}
      </div>
      <div style="margin-bottom:8px; font-size:14px; color:#CBD5E1;">
        <strong style="color:#6366F1;">Contact Phone:</strong> ${escapeHtml(clientData.mobile || 'N/A')}
      </div>
      <div style="font-size:14px; color:#CBD5E1;">
        <strong style="color:#6366F1;">Client ID:</strong> ${escapeHtml(clientData.clientId || clientData.companyName || to)}
      </div>
    </div>

    <p class="body-text">You can now submit custom project blueprints, inspect milestones, view real-time build activity, approve quotations, and download software deliverables.</p>
    
    <div style="text-align: center; margin: 32px 0;">
      <a href="${PUBLIC_DOMAIN}/portal/client-login" class="action-btn">Enter Client Hub Console →</a>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'CLIENT ONBOARDING') });
};

// 2. Verification OTP Email
const sendVerificationOTPEmail = async (to, name, otpCode) => {
  const subject = `Zentrio — Verification Security Code: ${otpCode}`;
  const text = `Hello ${name},\n\nYour one-time security verification code is: ${otpCode}\n\nThis code is valid for 10 minutes. Do not share this code with anyone.`;
  
  const innerHtml = `
    <h1 class="body-title">Identity Verification Required 🔒</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">To authenticate your single sign-on request and secure your workspace credentials, please enter the verification code below:</p>
    
    <div style="text-align: center; margin: 35px 0;">
      <div style="display: inline-block; background: linear-gradient(135deg, rgba(99,102,241,0.1) 0%, rgba(0,223,216,0.1) 100%); border: 2px dashed #6366F1; border-radius: 16px; padding: 22px 48px; font-size: 32px; font-weight: 900; letter-spacing: 0.3em; color: #FFFFFF; font-family: monospace; box-shadow: 0 8px 25px rgba(99,102,241,0.25);">
        ${escapeHtml(otpCode)}
      </div>
    </div>

    <div class="badge-box" style="margin-top:24px; border-color: rgba(245, 158, 11, 0.3); background-color: rgba(245, 158, 11, 0.05);">
      <div class="badge-label" style="color:#F59E0B;">⏰ Security Expiration & Policy</div>
      <div class="badge-value" style="font-size:13px; color:#E2E8F0; font-weight: 500; line-height: 1.6;">
        • This code is valid for exactly <strong>10 minutes</strong>.<br>
        • Zentrio engineers will <strong>never</strong> ask for your verification code.<br>
        • If you did not initiate this request, please safely disregard this notice.
      </div>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'SECURITY AUTHENTICATION') });
};

// 3. Password Reset Email
const sendPasswordResetEmail = async (to, name, resetUrl) => {
  const subject = 'Reset Your Zentrio Account Password';
  const text = `Hello ${name},\n\nA password reset request was initiated for your account. Reset your password at: ${resetUrl}\n\nThis link is valid for 15 minutes.`;
  
  const innerHtml = `
    <h1 class="body-title">Password Reset Request 🔑</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">We received a session password reset request for your Zentrio developer account. Click the action button below to set a new password:</p>
    
    <div style="text-align: center; margin: 35px 0;">
      <a href="${escapeHtml(resetUrl)}" class="action-btn">Reset My Password →</a>
    </div>

    <div class="badge-box">
      <div class="badge-label">Security Expiration</div>
      <div class="badge-value" style="font-size:13px; color:#94A3B8; font-weight: 500;">
        For security purposes, this password reset token will expire in <strong>15 minutes</strong>. If you did not initiate this change, your credentials remain secure.
      </div>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'SECURITY DESK') });
};

// 4. Inbound Contact Confirmation To Customer (Extremely Detailed & High UX)
const sendContactConfirmationToCustomer = async (to, name) => {
  const ticketId = `#ZEN-2026-${Math.floor(10000 + Math.random() * 90000)}`;
  const timestamp = new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' });
  const subject = `Zentrio — Inquiry Received [Ticket ${ticketId}]`;
  
  const text = `Hello ${name},\n\nThank you for reaching out to Zentrio! We have logged your inquiry (Ticket ID: ${ticketId}).\nSubmission Time: ${timestamp} (IST)\nExpected SLA: Response within 4 to 12 hours.\n\nConnect with us:\n💬 WhatsApp: https://chat.whatsapp.com/E5S9aCFY4vj0fglz8874Yj\n📸 Instagram: https://instagram.com/zentrio3\n📧 Support: zentriotechnology3@gmail.com`;

  const innerHtml = `
    <h1 class="body-title">Inquiry Logged & Queued 📋</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">Thank you for contacting <strong>Zentrio</strong>. We have logged your request into our engineering triage queue and assigned a lead team member to analyze your message.</p>

    <!-- Rich Ticket Breakdown Summary -->
    <div class="badge-box">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom:12px; margin-bottom:14px;">
        <div>
          <div class="badge-label">Ticket Reference ID</div>
          <div class="badge-value" style="color:#00DFD8; font-size:18px; font-family:monospace;">${ticketId}</div>
        </div>
        <div style="text-align:right;">
          <div class="badge-label">Status</div>
          <div class="badge-value" style="color:#10B981; font-size:13px;">● Triage Active</div>
        </div>
      </div>

      <div style="font-size:13px; color:#CBD5E1; line-height:1.8;">
        <strong style="color:#6366F1;">Submission Timestamp:</strong> ${timestamp} (IST)<br>
        <strong style="color:#6366F1;">Assigned Unit:</strong> AI Architecture & Enterprise Software Desk<br>
        <strong style="color:#6366F1;">Guaranteed SLA:</strong> ⚡ Detailed response within <strong>4 to 12 hours</strong><br>
        <strong style="color:#6366F1;">Primary Contact Email:</strong> ${escapeHtml(to)}
      </div>
    </div>

    <!-- Next Steps Checklist -->
    <p class="body-text" style="color:#FFFFFF; font-weight:700; margin-bottom:12px;">📋 What Happens Next?</p>
    <div style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 18px 20px; margin-bottom: 28px;">
      <div style="margin-bottom:12px; font-size:13px; color:#E2E8F0;">
        <span style="background:#6366F1; color:#FFF; font-weight:800; border-radius:50%; width:20px; height:20px; display:inline-block; text-align:center; line-height:20px; font-size:11px; margin-right:8px;">1</span>
        <strong>Requirement Review:</strong> Our AI Lead Architect inspects your project specifications.
      </div>
      <div style="margin-bottom:12px; font-size:13px; color:#E2E8F0;">
        <span style="background:#6366F1; color:#FFF; font-weight:800; border-radius:50%; width:20px; height:20px; display:inline-block; text-align:center; line-height:20px; font-size:11px; margin-right:8px;">2</span>
        <strong>Blueprint Preparation:</strong> We construct a modular tech stack & budget proposal.
      </div>
      <div style="font-size:13px; color:#E2E8F0;">
        <span style="background:#6366F1; color:#FFF; font-weight:800; border-radius:50%; width:20px; height:20px; display:inline-block; text-align:center; line-height:20px; font-size:11px; margin-right:8px;">3</span>
        <strong>Direct Contact:</strong> An engineer reaches out to you via email or schedules a call.
      </div>
    </div>

    <!-- Quick Communication Action Grid -->
    <p class="body-text" style="color:#FFFFFF; font-weight:700; margin-bottom:12px;">⚡ Need Urgent Assistance?</p>
    <table cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:24px;">
      <tr>
        <td style="padding-right:6px; width:50%;">
          <a href="https://chat.whatsapp.com/E5S9aCFY4vj0fglz8874Yj" target="_blank" style="display:block; text-decoration:none; text-align:center; padding:14px 10px; background:rgba(37,211,102,0.1); border:1px solid rgba(37,211,102,0.3); border-radius:12px;">
            <div style="font-size:20px; margin-bottom:4px;">💬</div>
            <div style="color:#25D366; font-size:13px; font-weight:700;">WhatsApp Group</div>
          </a>
        </td>
        <td style="padding-left:6px; width:50%;">
          <a href="mailto:zentriotechnology3@gmail.com" style="display:block; text-decoration:none; text-align:center; padding:14px 10px; background:rgba(99,102,241,0.1); border:1px solid rgba(99,102,241,0.3); border-radius:12px;">
            <div style="font-size:20px; margin-bottom:4px;">📧</div>
            <div style="color:#6366F1; font-size:13px; font-weight:700;">Direct Email</div>
          </a>
        </td>
      </tr>
    </table>
  `;

  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'CUSTOMER DESK') });
};

// 5. Inbound Inquiry Alert To Admin
const sendContactInquiryToAdmin = async (details) => {
  const subject = `[Website Inquiry] ${details.subject || 'New Contact Request'} — ${details.name}`;
  const text = `Name: ${details.name}\nEmail: ${details.email}\nPhone: ${details.phone || 'N/A'}\nCompany: ${details.company || 'N/A'}\nTime: ${details.submissionTime}\nIP: ${details.ip}\n\nMessage:\n${details.message}`;
  
  const innerHtml = `
    <h1 class="body-title">Inbound Website Lead Alert 🔔</h1>
    <div class="badge-box">
      <div style="margin-bottom:8px;"><span class="badge-label">Lead Name:</span> <span style="color:#FFF; font-weight:700;">${escapeHtml(details.name)}</span></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Work Email:</span> <a href="mailto:${escapeHtml(details.email)}" style="color:#6366F1; font-weight:700;">${escapeHtml(details.email)}</a></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Phone:</span> <span style="color:#FFF;">${escapeHtml(details.phone || 'N/A')}</span></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Company:</span> <span style="color:#FFF;">${escapeHtml(details.company || 'N/A')}</span></div>
      <div style="margin-bottom:8px;"><span class="badge-label">Submission Time:</span> <span style="color:#FFF;">${escapeHtml(details.submissionTime)}</span></div>
      <div><span class="badge-label">Client IP:</span> <span style="color:#FFF;">${escapeHtml(details.ip)}</span></div>
    </div>
    
    <p class="body-text" style="color:#FFF; font-weight:700; margin-bottom:10px;">Inquiry Message Content:</p>
    <div style="background-color:rgba(255,255,255,0.03); border:1px solid #1E293B; padding:18px; border-radius:12px; font-style:italic; line-height:1.6; color:#E2E8F0; white-space:pre-wrap;">${escapeHtml(details.message)}</div>
  `;
  
  return sendEmail({
    to: ADMIN_EMAIL,
    subject,
    text,
    html: wrapTemplate(subject, innerHtml, 'ADMIN ALERT'),
    replyTo: details.email
  });
};

// 6. Project Assigned Email
const sendProjectAssignedEmail = async (to, name, projectName, clientName, deadline) => {
  const subject = `New Project Assignment: ${projectName}`;
  const text = `Hello ${name},\n\nYou have been assigned to project: "${projectName}".\nClient: ${clientName}\nDeadline: ${deadline}`;
  
  const innerHtml = `
    <h1 class="body-title">New Project Assignment 💻</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">You have been assigned as a developer to the following active workspace project:</p>
    
    <div class="badge-box">
      <div style="margin-bottom: 12px;">
        <div class="badge-label">Project Title</div>
        <div class="badge-value" style="font-size:18px; color:#6366F1;">${escapeHtml(projectName)}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div class="badge-label">Assigned Client</div>
        <div class="badge-value">${escapeHtml(clientName)}</div>
      </div>
      <div>
        <div class="badge-label">Delivery Deadline</div>
        <div class="badge-value" style="color:#EC4899;">${escapeHtml(deadline)}</div>
      </div>
    </div>

    <p class="body-text">Please review the project parameters and check ticket files in your terminal console.</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${APP_URL}/portal/worker-login" class="action-btn">Open Worker Terminal →</a>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'WORKER OPERATIONS') });
};

// 7. Project Completed Email
const sendProjectCompletedEmail = async (to, name, projectName) => {
  const subject = `Project Completed — ${projectName}`;
  const text = `Hello ${name},\n\nWe are happy to notify you that project "${projectName}" has been marked as Completed!`;
  
  const innerHtml = `
    <h1 class="body-title">Project Delivered & Completed 🎉</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">We are delighted to report that the engineering pipeline for your project has been completed, tested, and marked ready for final delivery.</p>
    
    <div class="badge-box">
      <div class="badge-label">Project Delivered</div>
      <div class="badge-value" style="color:#10B981; font-size:18px;">${escapeHtml(projectName)}</div>
    </div>

    <p class="body-text">You can now access your dashboard to view the project reports and download associated deliverables.</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${APP_URL}/portal/client-login" class="action-btn">Inspect Deliverables →</a>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'DELIVERY DESK') });
};

// 8. Account Approved Email
const sendAccountApprovedEmail = async (to, name) => {
  const subject = 'Your Developer Account has been Approved';
  const text = `Hello ${name},\n\nYour Worker account has been approved by the Zentrio Admin. Log in at: ${APP_URL}/portal/worker-login`;
  
  const innerHtml = `
    <h1 class="body-title">Account Verified & Approved ✅</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">We are pleased to inform you that your developer credentials have been verified and approved by Zentrio administration.</p>
    
    <div class="badge-box">
      <div class="badge-label">Assigned Role</div>
      <div class="badge-value" style="color:#00DFD8;">Worker Terminal Console Access</div>
    </div>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${APP_URL}/portal/worker-login" class="action-btn">Access Worker Terminal →</a>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'WORKER OPERATIONS') });
};

// 9. Account Rejected Email
const sendAccountRejectedEmail = async (to, name) => {
  const subject = 'Worker Account Status Update';
  const text = `Hello ${name},\n\nWe regret to inform you that your worker account registration could not be approved at this time.`;
  
  const innerHtml = `
    <h1 class="body-title">Worker Application Status Update</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">We regret to inform you that your registration application for worker/engineer privileges could not be approved at this time.</p>
    
    <div class="badge-box" style="border-color: rgba(239, 68, 68, 0.3); background-color: rgba(239, 68, 68, 0.05);">
      <div class="badge-label" style="color:#EF4444;">Status</div>
      <div class="badge-value" style="color:#EF4444;">Application Declined</div>
    </div>
  `;
  
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'WORKER OPERATIONS') });
};

// 10. Admin General Notification
const sendAdminNotification = async (subject, text, htmlContent) => {
  const defaultHtml = `<h1 class="body-title">Admin Alert Notification</h1><p class="body-text">${escapeHtml(text)}</p>`;
  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Zentrio Admin Alert] ${subject}`,
    text,
    html: wrapTemplate(escapeHtml(subject), htmlContent || defaultHtml, 'ADMIN MONITOR'),
    replyTo: ADMIN_EMAIL
  });
};

// 11. Project Request Notification
const sendProjectRequestNotification = async (to, name, projectName) => {
  const subject = 'Zentrio — Project Request Received';
  const text = `Hello ${name},\n\nWe have received your project request for "${projectName}". Our team will review it shortly.`;
  const innerHtml = `
    <h1 class="body-title">Project Request Received 📥</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">Your new project request has been logged and entered into our engineering triage queue.</p>
    
    <div class="badge-box">
      <div class="badge-label">Project Title</div>
      <div class="badge-value">${escapeHtml(projectName)}</div>
    </div>

    <p class="body-text">An AI Lead Engineer will analyze your technical specifications and prepare a formal modular quotation.</p>
  `;
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'PROJECT DESK') });
};

// 12. Quotation Notification
const sendQuotationNotification = async (to, name, projectName, amount) => {
  const subject = 'Zentrio — Quotation Ready for Approval';
  const text = `Hello ${name},\n\nA quotation of ₹${amount} is ready for your project "${projectName}".`;
  const innerHtml = `
    <h1 class="body-title">Quotation Ready for Approval 💰</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">Our engineering team has analyzed your specifications and uploaded a budget estimate for your review:</p>
    
    <div class="badge-box">
      <div style="margin-bottom:10px;">
        <div class="badge-label">Target Project</div>
        <div class="badge-value">${escapeHtml(projectName)}</div>
      </div>
      <div>
        <div class="badge-label">Quotation Amount</div>
        <div class="badge-value" style="color:#00DFD8; font-size:22px;">₹${escapeHtml(amount)}</div>
      </div>
    </div>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${APP_URL}/portal/client-login" class="action-btn">Review Quotation →</a>
    </div>
  `;
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'FINANCE DESK') });
};

// 13. Invoice Notification
const sendInvoiceNotification = async (to, name, invoiceId, amount, dueDate) => {
  const subject = `Zentrio — Invoice Generated [${invoiceId}]`;
  const text = `Hello ${name},\n\nA new invoice ${invoiceId} has been generated for ₹${amount}. Due: ${dueDate}`;
  const innerHtml = `
    <h1 class="body-title">Invoice Issued 🧾</h1>
    <p class="body-text">Hello <strong>${escapeHtml(name)}</strong>,</p>
    <p class="body-text">A new payment invoice has been generated for your active development workspace:</p>
    
    <div class="badge-box">
      <div style="margin-bottom:10px;">
        <div class="badge-label">Invoice Reference</div>
        <div class="badge-value" style="font-family:monospace;">${escapeHtml(invoiceId)}</div>
      </div>
      <div style="margin-bottom:10px;">
        <div class="badge-label">Amount Due</div>
        <div class="badge-value" style="color:#00DFD8; font-size:20px;">₹${escapeHtml(amount)}</div>
      </div>
      <div>
        <div class="badge-label">Payment Due Date</div>
        <div class="badge-value" style="color:#EC4899;">${escapeHtml(dueDate)}</div>
      </div>
    </div>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${APP_URL}/portal/client-login" class="action-btn">Pay Invoice Online →</a>
    </div>
  `;
  return sendEmail({ to, subject, text, html: wrapTemplate(subject, innerHtml, 'FINANCE DESK') });
};

// 14. Subscribe Welcome Email
async function sendSubscribeWelcomeEmail(toEmail) {
  const subject = '🎉 Welcome to Zentrio — Newsletter Subscribed!';
  const text = `Welcome to Zentrio!\n\nThank you for subscribing to our AI engineering updates.\nConnect with us:\n💬 WhatsApp: https://chat.whatsapp.com/E5S9aCFY4vj0fglz8874Yj\n📸 Instagram: @zentrio3 — https://instagram.com/zentrio3\n📧 Email: zentriotechnology3@gmail.com`;

  const innerHtml = `
    <h1 class="body-title">You're Subscribed! 🎉</h1>
    <p class="body-text">Thank you for joining the Zentrio engineering community! You'll receive our quarterly software releases, AI architecture breakdowns, and product announcements.</p>
    
    <div class="badge-box">
      <div class="badge-label">Community Links</div>
      <div style="margin-top:10px; font-size:14px; color:#E2E8F0;">
        • <a href="https://chat.whatsapp.com/E5S9aCFY4vj0fglz8874Yj" target="_blank" style="color:#25D366; font-weight:700;">Join WhatsApp Community →</a><br>
        • <a href="https://instagram.com/zentrio3" target="_blank" style="color:#E1306C; font-weight:700;">Follow on Instagram @zentrio3 →</a>
      </div>
    </div>
  `;

  return sendEmail({ to: toEmail, subject, text, html: wrapTemplate(subject, innerHtml, 'COMMUNITY') });
}

module.exports = {
  sendWelcomeEmail,
  sendVerificationOTPEmail,
  sendPasswordResetEmail,
  sendAccountApprovedEmail,
  sendProjectAssignedEmail,
  sendProjectCompletedEmail,
  sendAccountRejectedEmail,
  sendAdminNotification,
  sendProjectRequestNotification,
  sendQuotationNotification,
  sendInvoiceNotification,
  sendContactInquiryToAdmin,
  sendContactConfirmationToCustomer,
  sendSubscribeWelcomeEmail
};
