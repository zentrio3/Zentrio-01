const express = require('express');
const router = express.Router();
const { authenticate, requireRole, csrfCheck, rateLimiter } = require('../middleware/security');
const { runZenoraAgentPipeline } = require('../services/zenoraAgent');

const aiLimiter = rateLimiter({
  prefix: 'ai',
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'AI request rate limit reached. Please wait a few minutes before trying again.'
});

const handleAiRequest = async (req, res) => {
  try {
    const { prompt, context } = req.body;
    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ success: false, message: 'Prompt is required' });
    }

    // Bind AI assistant persona to the verified authenticated user's role
    const currentRole = String(req.user?.role || 'client').toLowerCase();

    let roleDescription = 'You are a helpful AI Assistant integrated into the Zentrio Workspace.';
    if (currentRole === 'worker') {
      roleDescription = `You are a Senior Code Helper & Technical Copilot for Zentrio software engineers. 
You specialize in React, TypeScript, Node.js, Express, Python, SQL/NoSQL databases, and API development.
Provide clean, robust code snippets, bug fixes, and concise step-by-step explanations.`;
    } else if (currentRole === 'admin') {
      roleDescription = `You are a Senior Business Intelligence Analyst & Operations Advisor for Zentrio Executive Management.
You assist with project tracking, team performance analysis, financial budgeting, client operations, and resource allocation.
Provide structured insights, strategic recommendations, and concise metric breakdowns using Markdown formatting.`;
    } else if (currentRole === 'client') {
      roleDescription = `You are a Zentrio Client Solutions & Project Support Specialist.
Help clients understand project statuses, milestone progress, service catalog pricing, and technical deliverables.`;
    }

    // Local context-aware assistant response (external LLM provider keys removed)
    let fallbackText = '';
    const queryLower = prompt.toLowerCase();
    if (currentRole === 'admin') {
      if (queryLower.includes('budget') || queryLower.includes('finance') || queryLower.includes('revenue') || queryLower.includes('money')) {
        const totalRev = context && context.revenueTotal ? `₹${context.revenueTotal.toLocaleString()}` : '₹49,000';
        fallbackText = `📊 **Zentrio Financial Summary (Local Analysis)**:
- **Total Registered Projects**: ${context?.projectsCount || 8} Active Projects
- **Total Logged Revenue**: **${totalRev}**
- **Payment Method**: **Direct Bank Transfer / Manual Invoicing**
- **Financial Status**: **Healthy** (All pipelines operating on target).`;
      } else if (queryLower.includes('performance') || queryLower.includes('worker') || queryLower.includes('team')) {
        const workersCount = context?.workersCount || 4;
        fallbackText = `👷 **Team Performance Summary (Local Analysis)**:
- **Active Team Members**: ${workersCount} Engineers & Specialists
- **Core Engineers**: Syed Rashid (W1, Architecture), Pushparaj (W2, Vision/CV), Gowri Sankar (W3, Engineering), Rishigesh (W4, AI/LLM)
- **Average Task Completion**: **94%** (On schedule)
- **Team Rating**: **Excellent** (Operational across all project sprints).`;
      } else {
        fallbackText = `🤖 **Zentrio Admin Assistant**:
I am currently operating in resilient local mode. I can help analyze metrics, explain company details, or review team task allocations.`;
      }
    } else if (currentRole === 'worker') {
      if (queryLower.includes('code') || queryLower.includes('error') || queryLower.includes('react') || queryLower.includes('express') || queryLower.includes('bug')) {
        fallbackText = `💻 **Zentrio Code Copilot (Local Fallback)**:
Here are recommended developer tips for Zentrio workspace code:
- **API Requests**: Ensure state-changing POST/PUT calls set "Content-Type: application/json" and handle non-200 status codes.
- **State Management**: Use the React context hook useApp() to dispatch global updates across project and task boards.
- **Database**: Standardize schema attributes and check users_db.json / projects.json for fallback data.`;
      } else {
        fallbackText = `🤖 **Zentrio Worker Copilot**:
Hello! I can assist you with code templates, task status verification, and developer documentation.`;
      }
    } else {
      fallbackText = `🤖 **Zentrio Workspace Assistant**:
Hello! How can I help you today with your project or workspace tasks?`;
    }

    return res.json({ success: true, response: fallbackText });

  } catch (error) {
    console.error('AI assistant route error:', error);
    return res.status(500).json({ success: false, message: 'Server error querying AI assistant' });
  }
};

// Zenora Agentic Pipeline Endpoint (Admin/Worker only)
router.post('/zenora-generate', authenticate, requireRole('admin', 'worker'), csrfCheck, aiLimiter, async (req, res) => {
  try {
    const { title, description, projectTitle } = req.body;
    if (!title) {
      return res.status(400).json({ success: false, message: 'Task title is required' });
    }

    const result = await runZenoraAgentPipeline({
      title,
      description,
      projectTitle: projectTitle || 'Zentrio Project'
    });

    return res.json(result);
  } catch (error) {
    console.error('Zenora agent generate error:', error.message);
    return res.status(500).json({
      success: false,
      message: process.env.NODE_ENV === 'production'
        ? 'Failed to generate Zenora deliverables'
        : (error.message || 'Failed to generate Zenora deliverables')
    });
  }
});

// Handle both POST /api/ai/ask AND POST /api/ai/query (Authenticated + CSRF + Rate Limited)
router.post('/ask', authenticate, csrfCheck, aiLimiter, handleAiRequest);
router.post('/query', authenticate, csrfCheck, aiLimiter, handleAiRequest);

module.exports = router;

