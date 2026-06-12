require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 5000;
const MAX_FILE_SIZE = Number(process.env.MAX_FILE_SIZE || 10 * 1024 * 1024);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
});

const usersById = new Map();
const usersByEmail = new Map();
const sessions = new Map();
const chatsByUser = new Map();

const now = () => new Date().toISOString();
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));
const hashPassword = (password) => crypto.createHash('sha256').update(password).digest('hex');

const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  grade: user.grade,
  subjects: user.subjects,
  totalDoubts: user.totalDoubts,
  createdAt: user.createdAt,
});

const getUserChats = (userId) => {
  if (!chatsByUser.has(userId)) chatsByUser.set(userId, []);
  return chatsByUser.get(userId);
};

const createToken = (userId) => {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, userId);
  return token;
};

const protect = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const userId = token ? sessions.get(token) : null;

  if (!userId || !usersById.has(userId)) {
    return res.status(401).json({ success: false, message: 'Please log in to continue' });
  }

  req.user = usersById.get(userId);
  req.token = token;
  next();
};

const makeMessage = (role, content, inputType = 'text', extra = {}) => ({
  _id: newId(),
  role,
  content,
  inputType,
  timestamp: now(),
  ...extra,
});

const makeSummary = (chat) => {
  const lastMessage = [...chat.messages].reverse().find((message) => message.role === 'assistant')
    || chat.messages[chat.messages.length - 1];

  return {
    _id: chat._id,
    title: chat.title,
    subject: chat.subject,
    lastActivity: chat.lastActivity,
    createdAt: chat.createdAt,
    messageCount: chat.messages.length,
    lastMessage: lastMessage?.content?.slice(0, 120) || '',
  };
};

const makeTitle = (text) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  return clean.length > 48 ? `${clean.slice(0, 48)}...` : clean;
};

const detectSubject = (question, preferredSubject = 'General') => {
  if (preferredSubject && preferredSubject !== 'General') return preferredSubject;

  const text = question.toLowerCase();
  const rules = [
    ['Mathematics', /equation|solve|factor|algebra|geometry|quadratic|x\^|derivative|integral|matrix|probability/],
    ['Physics', /force|motion|velocity|acceleration|newton|energy|gravity|current|voltage|wave|momentum/],
    ['Chemistry', /atom|molecule|reaction|acid|base|bond|periodic|chemical|molar|organic/],
    ['Biology', /cell|photosynthesis|plant|animal|dna|protein|organ|respiration|biology|enzyme/],
    ['History', /empire|war|revolution|king|queen|ancient|medieval|history|civilization/],
    ['Geography', /map|climate|river|mountain|plateau|ocean|geography|earthquake|soil/],
    ['Computer Science', /code|program|javascript|python|algorithm|database|array|function|computer/],
    ['Economics', /market|demand|supply|inflation|gdp|economy|price|cost|revenue/],
    ['English', /grammar|poem|essay|noun|verb|sentence|literature|english/],
  ];

  return rules.find(([, pattern]) => pattern.test(text))?.[0] || 'General';
};

const demoAnswer = ({ question, subject, inputType }) => {
  if (inputType === 'image') {
    return `## Image received\n\nI received the uploaded image and saved it into this conversation. In demo mode, I cannot truly read the image pixels, but the app flow is working end to end.\n\n## Best next step\n\nType the exact question from the image in the text box and I will solve it step by step.\n\nDetected subject: **${subject}**.`;
  }

  if (inputType === 'voice') {
    return `## Voice note received\n\nYour voice message was accepted and converted into a demo transcript. Real transcription can be enabled by adding an AssemblyAI key later.\n\n## Answer path\n\n1. Confirm the spoken doubt as text.\n2. Identify the subject and key concept.\n3. Break the solution into small steps.\n\nDetected subject: **${subject}**.`;
  }

  const lower = question.toLowerCase();

  if (lower.includes('photosynthesis')) {
    return `## Short answer\n\nPhotosynthesis is the process plants use to make food from sunlight, carbon dioxide, and water.\n\n## Step-by-step\n\n1. Leaves absorb sunlight using chlorophyll.\n2. Roots bring water from the soil.\n3. Tiny openings in leaves take in carbon dioxide.\n4. The plant turns these into glucose, which is food.\n5. Oxygen is released as a by-product.\n\nThe simple equation is:\n\n\`carbon dioxide + water + sunlight -> glucose + oxygen\``;
  }

  if (lower.includes('x^2') || lower.includes('quadratic') || lower.includes('x2')) {
    return `## Factoring method\n\nFor a quadratic like \`x^2 + 5x + 6 = 0\`, find two numbers that multiply to \`6\` and add to \`5\`.\n\nThose numbers are \`2\` and \`3\`.\n\nSo:\n\n\`x^2 + 5x + 6 = (x + 2)(x + 3)\`\n\nSet each factor to zero:\n\n1. \`x + 2 = 0\`, so \`x = -2\`\n2. \`x + 3 = 0\`, so \`x = -3\`\n\n## Final answer\n\n\`x = -2\` or \`x = -3\``;
  }

  if (lower.includes('newton')) {
    return `## Newton's laws in simple words\n\n1. **First law:** Objects keep doing what they are doing unless a force changes that.\n2. **Second law:** More force creates more acceleration. The formula is \`F = ma\`.\n3. **Third law:** Every action has an equal and opposite reaction.\n\nA useful way to remember them is: motion resists change, force changes motion, and forces come in pairs.`;
  }

  return `## Answer\n\nThis is a demo AI response for your ${subject} doubt:\n\n> ${question}\n\n## How to approach it\n\n1. Identify the main concept in the question.\n2. Write down the given information.\n3. Choose the formula, rule, or definition that applies.\n4. Solve one step at a time and check the final answer.\n\n## Tip\n\nFor the real AI tutor output, add a Groq API key in the server environment. The app is already wired so the frontend, backend, authentication, chat history, and message flow are working.`;
};

const generateAnswer = async ({ question, subject, history, inputType }) => {
  const key = process.env.GROQ_API_KEY;
  const hasRealKey = key && !/your|demo|placeholder/i.test(key);

  if (hasRealKey && inputType === 'text') {
    try {
      const Groq = require('groq-sdk');
      const groq = new Groq({ apiKey: key });
      const response = await groq.chat.completions.create({
        model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'You are a clear, encouraging academic tutor. Give step-by-step explanations in markdown.',
          },
          ...history.slice(-8).map((message) => ({
            role: message.role === 'assistant' ? 'assistant' : 'user',
            content: message.content,
          })),
          {
            role: 'user',
            content: `Subject: ${subject}\nQuestion: ${question}`,
          },
        ],
        max_tokens: 1000,
      });

      return response.choices[0].message.content;
    } catch (error) {
      console.warn(`Groq unavailable, using demo answer: ${error.message}`);
    }
  }

  return demoAnswer({ question, subject, inputType });
};

const findChat = (req, res) => {
  const chat = getUserChats(req.user._id).find((item) => item._id === req.params.id);

  if (!chat) {
    res.status(404).json({ success: false, message: 'Conversation not found' });
    return null;
  }

  return chat;
};

app.get('/api/health', (req, res) => {
  res.json({
    status: 'AI Doubt Solver server is running',
    mode: process.env.GROQ_API_KEY ? 'groq-ready' : 'demo',
    timestamp: now(),
  });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, grade = 'Other', subjects = [] } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!name || !normalizedEmail || !password) {
    return res.status(400).json({ success: false, message: 'Name, email, and password are required' });
  }

  if (String(password).length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
  }

  if (usersByEmail.has(normalizedEmail)) {
    return res.status(409).json({ success: false, message: 'An account with this email already exists' });
  }

  const user = {
    _id: newId(),
    name: String(name).trim(),
    email: normalizedEmail,
    passwordHash: hashPassword(password),
    grade,
    subjects: Array.isArray(subjects) ? subjects : [],
    totalDoubts: 0,
    createdAt: now(),
  };

  usersById.set(user._id, user);
  usersByEmail.set(user.email, user);

  const token = createToken(user._id);
  res.status(201).json({ success: true, token, user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = usersByEmail.get(normalizedEmail);

  if (!user || user.passwordHash !== hashPassword(password || '')) {
    return res.status(401).json({ success: false, message: 'Invalid email or password' });
  }

  const token = createToken(user._id);
  res.json({ success: true, token, user: publicUser(user) });
});

app.get('/api/auth/me', protect, (req, res) => {
  res.json({ success: true, user: publicUser(req.user) });
});

app.get('/api/chats', protect, (req, res) => {
  const chats = getUserChats(req.user._id)
    .slice()
    .sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity))
    .map(makeSummary);

  res.json({ success: true, chats });
});

app.get('/api/chats/stats', protect, (req, res) => {
  const chats = getUserChats(req.user._id);
  const subjectBreakdown = chats.reduce((acc, chat) => {
    acc[chat.subject] = (acc[chat.subject] || 0) + 1;
    return acc;
  }, {});

  res.json({
    success: true,
    stats: {
      totalChats: chats.length,
      totalDoubts: req.user.totalDoubts,
      subjectBreakdown,
    },
  });
});

app.post('/api/chats', protect, (req, res) => {
  const chat = {
    _id: newId(),
    user: req.user._id,
    title: 'New Conversation',
    subject: req.body.subject || 'General',
    messages: [],
    createdAt: now(),
    lastActivity: now(),
  };

  getUserChats(req.user._id).unshift(chat);
  res.status(201).json({ success: true, chat });
});

app.get('/api/chats/:id', protect, (req, res) => {
  const chat = findChat(req, res);
  if (!chat) return;

  res.json({ success: true, chat });
});

app.delete('/api/chats/:id', protect, (req, res) => {
  const chats = getUserChats(req.user._id);
  const index = chats.findIndex((chat) => chat._id === req.params.id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Conversation not found' });
  }

  chats.splice(index, 1);
  res.json({ success: true, message: 'Conversation deleted' });
});

app.post('/api/chats/:id/text', protect, async (req, res, next) => {
  try {
    const chat = findChat(req, res);
    if (!chat) return;

    const question = String(req.body.question || '').trim();
    if (!question) {
      return res.status(400).json({ success: false, message: 'Question is required' });
    }

    const subject = detectSubject(question, req.body.subject);
    const userMessage = makeMessage('user', question, 'text');
    chat.messages.push(userMessage);
    chat.subject = subject;
    if (chat.title === 'New Conversation') chat.title = makeTitle(question);

    const answer = await generateAnswer({
      question,
      subject,
      history: chat.messages,
      inputType: 'text',
    });
    const assistantMessage = makeMessage('assistant', answer, 'text');

    chat.messages.push(assistantMessage);
    chat.lastActivity = now();
    req.user.totalDoubts += 1;

    res.json({ success: true, userMessage, assistantMessage, chat });
  } catch (error) {
    next(error);
  }
});

app.post('/api/chats/:id/image', protect, upload.single('image'), async (req, res, next) => {
  try {
    const chat = findChat(req, res);
    if (!chat) return;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Image file is required' });
    }

    const question = String(req.body.question || 'Please analyze this uploaded image.').trim();
    const subject = detectSubject(question, req.body.subject);
    const imageUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    const userMessage = makeMessage('user', req.body.question?.trim() || 'Uploaded an image for analysis.', 'image', { imageUrl });

    chat.messages.push(userMessage);
    chat.subject = subject;
    if (chat.title === 'New Conversation') chat.title = makeTitle(question);

    const answer = await generateAnswer({
      question,
      subject,
      history: chat.messages,
      inputType: 'image',
    });
    const assistantMessage = makeMessage('assistant', answer, 'text');

    chat.messages.push(assistantMessage);
    chat.lastActivity = now();
    req.user.totalDoubts += 1;

    res.json({ success: true, userMessage, assistantMessage, chat });
  } catch (error) {
    next(error);
  }
});

app.post('/api/chats/:id/voice', protect, upload.single('audio'), async (req, res, next) => {
  try {
    const chat = findChat(req, res);
    if (!chat) return;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Audio file is required' });
    }

    const transcript = 'Voice note received. Demo transcription is enabled for this local run.';
    const subject = detectSubject(transcript, req.body.subject);
    const userMessage = makeMessage('user', transcript, 'voice');

    chat.messages.push(userMessage);
    chat.subject = subject;
    if (chat.title === 'New Conversation') chat.title = makeTitle(transcript);

    const answer = await generateAnswer({
      question: transcript,
      subject,
      history: chat.messages,
      inputType: 'voice',
    });
    const assistantMessage = makeMessage('assistant', answer, 'text');

    chat.messages.push(assistantMessage);
    chat.lastActivity = now();
    req.user.totalDoubts += 1;

    res.json({ success: true, transcript, userMessage, assistantMessage, chat });
  } catch (error) {
    next(error);
  }
});

app.post('/api/doubts/ask', async (req, res, next) => {
  try {
    const question = String(req.body.question || '').trim();
    if (!question) {
      return res.status(400).json({ success: false, message: 'Question is required' });
    }

    const subject = detectSubject(question, req.body.subject);
    const answer = await generateAnswer({ question, subject, history: [], inputType: 'text' });

    res.status(201).json({
      doubt: {
        _id: newId(),
        question,
        subject,
        answer,
        explanation: answer,
        difficulty: 'Medium',
        tags: [subject],
        createdAt: now(),
      },
      tips: ['This compatibility route is using the same demo answer engine as chat mode.'],
    });
  } catch (error) {
    next(error);
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({
    success: false,
    message: err.message || 'Something went wrong',
  });
});

app.listen(PORT, () => {
  console.log(`AI Doubt Solver server running on http://127.0.0.1:${PORT}`);
  console.log(process.env.GROQ_API_KEY ? 'Groq key detected for text answers.' : 'Demo answer mode enabled.');
});
