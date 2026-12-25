const express = require('express');
const router = express.Router();
const { rateLimiter } = require('../middleware/security');

const chatLimiter = rateLimiter({
  prefix: 'public_chat',
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many chat queries. Please wait a few minutes and try again.'
});

// Knowledge Base Fallback Data
const SERVER_KB = {
  greetings: {
    patterns: ['hi', 'hello', 'hey', 'greetings', 'hola', 'good morning', 'good afternoon', 'good evening', 'howdy'],
    response: "Hello! Welcome to Zentrio. I'm your virtual assistant, and I can help you with details about our AI services, pricing plans, team members, and client projects. What can I do for you today?"
  },
  about: {
    patterns: ['who are you', 'what is zentrio', 'tell me about zentrio', 'what do you do', 'who we are', 'about the company', 'founded', 'history', 'progression', 'years'],
    response: "<strong>Zentrio</strong> is a software engineering and AI design collective founded in <strong>Q1 2024</strong>. We partner with growth-focused organizations to construct robust web platforms, mobile apps, and custom AI systems.<br><br>Our collective has delivered <strong>15+ projects</strong> with <strong>2+ years of engineering experience</strong> across cloud backends, predictive pipelines, and modern UI engineering."
  },
  services: {
    patterns: ['services', 'expertise', 'what do you offer', 'web app', 'mobile app', 'ios', 'android', 'machine learning', 'data analytics', 'ui', 'ux', 'design', 'development'],
    response: "We offer end-to-end development and intelligence solutions. Our core expertise includes:<br><br>" +
              "• <strong>Web Application</strong>: Full-stack React, Astro, and Node.js portals with secure JWT/CSRF sessions and cloud scaling.<br>" +
              "• <strong>Mobile Application</strong>: Cross-platform iOS/Android builds via Flutter and React Native with offline SQLite sync.<br>" +
              "• <strong>AI Chatbots & Assistants</strong>: Custom AI pipelines (Gemini, Claude, GPT) with RAG vector search engines.<br>" +
              "• <strong>Machine Learning</strong>: Neural network training, computer vision models (YOLO), and analytics.<br>" +
              "• <strong>Data Analytics</strong>: Python/Spark ETL pipelines and interactive BI dashboards.<br>" +
              "• <strong>UI & UX Design</strong>: Figma design systems, prototypes, and accessibility audits.<br><br>" +
              "Explore examples on our <a href='/projects' class='chat-link'>Projects Page</a>."
  },
  pricing: {
    patterns: ['price', 'pricing', 'cost', 'how much', 'fees', 'fixed fee', 'plans', 'discount', 'cheap', 'approx'],
    response: "There is no fixed price — all figures below are <strong>approx.</strong> starting estimates (final quote depends on your project requirements and criticality):<br><br>" +
              "• <strong>Web Application</strong>: Approx. ₹9,999<br>" +
              "• <strong>Mobile Application</strong>: Approx. ₹15,000<br>" +
              "• <strong>AI Chatbot</strong>: Approx. ₹18,999<br>" +
              "• <strong>Data Analytics</strong>: Approx. ₹12,999<br>" +
              "• <strong>UI/UX Design</strong>: Approx. ₹8,999<br>" +
              "• <strong>Branding & Logo</strong>: Approx. ₹2,000<br>" +
              "• <strong>Invitation Design</strong>: Approx. ₹999<br>" +
              "• <strong>Project Report</strong>: Approx. ₹1,500<br>" +
              "• <strong>Machine Learning</strong>: Approx. ₹20,000<br><br>" +
              "Browse full details on our <a href='/pricing' class='chat-link'>Pricing Page</a>."
  },
  team: {
    patterns: ['team', 'who works here', 'members', 'ceo', 'engineer', 'designer', 'founder', 'founders', 'syed', 'pushpa', 'gowri', 'rishi'],
    response: "Our core engineering leadership consists of:<br><br>" +
              "• <strong>1. Syed Rashid S (W1)</strong> — Co-Founder & Chief Architect (syedrashid272005@gmail.com)<br>" +
              "• <strong>2. Pushparaj B (W2)</strong> — Co-Founder & Computer Vision Lead (pushparajforyou6@gmail.com)<br>" +
              "• <strong>3. Gowri Sankar V S (W3)</strong> — Co-Founder & Engineering Lead (gxwr143@gmail.com)<br>" +
              "• <strong>4. Rishigesh K (W4)</strong> — Co-Founder & Lead AI Engineer (rishigeshkrishnasamy412@gmail.com)<br><br>" +
              "Meet the team on our <a href='/contact' class='chat-link'>Contact & Team Page</a>."
  },
  contact: {
    patterns: ['contact', 'support', 'email', 'phone', 'address', 'reach out', 'touch', 'location', 'map', 'inquire', 'help desk'],
    response: "You can reach out to our team via:<br><br>" +
              "• <strong>Email</strong>: <a href='mailto:zentrio3.contact@gmail.com' class='chat-link'>zentrio3.contact@gmail.com</a><br>" +
              "• <strong>Inquiry Form</strong>: Visit our <a href='/contact' class='chat-link'>Contact Page</a> to submit technical requirements.<br><br>" +
              "Or type <strong>'leave a message'</strong> or <strong>'inquire'</strong> right here."
  },
  login_signup: {
    patterns: ['login', 'signup', 'register', 'signin', 'account', 'sign up', 'log in', 'log out', 'logout'],
    response: "Access your client or workspace portal:<br><br>" +
              "• <a href='/portal/client-login' class='chat-link'>Log In</a> to your account.<br>" +
              "• <a href='/portal/client-register' class='chat-link'>Register / Sign Up</a> to create a new client account."
  },
  capabilities: {
    patterns: ['help', 'what can you do', 'questions', 'capability', 'features'],
    response: "I'm the Zentrio assistant. You can ask me:<br>" +
              "• <i>'What services do you provide?'</i><br>" +
              "• <i>'How much does a Web Application cost?'</i><br>" +
              "• <i>'Who are the founders?'</i><br>" +
              "• <i>'What tech stack do you use?'</i>"
  },
  technologies: {
    patterns: ['technology', 'technologies', 'tech stack', 'react', 'node', 'astro', 'firebase', 'firestore', 'express', 'javascript', 'typescript', 'python', 'pytorch', 'yolo', 'tailwind', 'database', 'jwt', 'security'],
    response: "Zentrio builds platforms on a modern, security-hardened stack:<br><br>" +
              "• <strong>Web & Workspace UI</strong>: Astro, React, TypeScript, Tailwind CSS.<br>" +
              "• <strong>Backend APIs</strong>: Node.js, Express.js with Helmet, CORS, CSRF double-submit cookies, and JWT `httpOnly` sessions.<br>" +
              "• <strong>Cloud Database & Storage</strong>: Firebase Firestore and Firebase Storage.<br>" +
              "• <strong>Email</strong>: Nodemailer (SMTP).<br>" +
              "• <strong>Machine Learning & AI</strong>: Python, PyTorch, YOLO vision models."
  }
};

const ZENTRIO_SYSTEM_PROMPT = `You are the official AI Assistant for Zentrio, a software engineering and AI collective founded in Q1 2024.
Core details of Zentrio:
- Founded: Q1 2024.
- Stats: 2+ years experience, 15+ completed projects, 99% client satisfaction.
- Services & Approx. Starting Estimates (INR — no fixed price; final quote depends on requirements):
  * Web Application: Approx. ₹9,999
  * Mobile Application: Approx. ₹15,000
  * AI Chatbot / RAG: Approx. ₹18,999
  * Data Analytics: Approx. ₹12,999
  * UI/UX Design: Approx. ₹8,999
  * Branding & Logo: Approx. ₹2,000
  * Invitation Design: Approx. ₹999
  * Project Report: Approx. ₹1,500
  * Machine Learning: Approx. ₹20,000
- Leadership Team:
  * 1. Syed Rashid S (W1): Co-Founder & Chief Architect (syedrashid272005@gmail.com)
  * 2. Pushparaj B (W2): Co-Founder & Computer Vision Lead (pushparajforyou6@gmail.com)
  * 3. Gowri Sankar V S (W3): Co-Founder & Engineering Lead (gxwr143@gmail.com)
  * 4. Rishigesh K (W4): Co-Founder & Lead AI Engineer (rishigeshkrishnasamy412@gmail.com)
- Contact: Email zentrio3.contact@gmail.com or visit /contact.
- Tech Stack: Astro, React, TypeScript, Tailwind CSS, Node.js/Express, Firebase Firestore & Storage, Python/PyTorch/YOLO.

Rules:
1. Answer Zentrio questions accurately using only the verified facts above.
2. Answer general technical questions clearly and concisely.
3. Format internal links as HTML anchors, e.g. '<a href="/pricing" class="chat-link">Pricing Page</a>'.
4. Do NOT include any <think> tags or raw scratchpad output.`;

// Chatbot query handler
router.post('/', chatLimiter, async (req, res) => {
  try {
    const { query } = req.body;
    if (!query) {
      return res.status(400).json({ success: false, message: 'Query is required' });
    }

    const cleanQuery = query.toLowerCase().trim();
    
    // First: Check if the query is a simple greeting
    if (SERVER_KB.greetings.patterns.some(pattern => cleanQuery === pattern)) {
      return res.status(200).json({ success: true, response: SERVER_KB.greetings.response });
    }

    // Local keyword matching response (external LLM provider keys removed)
    let botResponse = null;
    for (const key in SERVER_KB) {
      const kbItem = SERVER_KB[key];
      if (kbItem.patterns.some(pattern => cleanQuery.includes(pattern))) {
        botResponse = kbItem.response;
        break;
      }
    }

    if (!botResponse) {
      botResponse = "I'm sorry, I didn't quite catch that. Could you please rephrase or ask about our services, pricing, team members, or how to contact us?<br><br>" +
                    "You can also email us directly at <a href='mailto:zentriotechnology3@gmail.com' class='chat-link'>zentriotechnology3@gmail.com</a>.";
    }

    return res.status(200).json({ success: true, response: botResponse });
  } catch (error) {
    console.error('Chat API error:', error);
    return res.status(500).json({ success: false, message: 'Server error processing chat' });
  }
});

module.exports = router;
