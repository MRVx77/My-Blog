import bodyParser from "body-parser";
import express from "express";
import nodemailer from "nodemailer";
import twilio from "twilio";
import path from "path";
import fs from "fs/promises";
import fsSync from "fs";
import multer from "multer";
import methodOverride from "method-override";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

let post = [];

app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(methodOverride("_method"));

const DATA_FILE = path.join(__dirname, "data", "posts.json");

// Read/write helper functions
async function readPosts() {
  try {
    const txt = await fs.readFile(DATA_FILE, "utf8");
    return JSON.parse(txt || "[]");
  } catch (err) {
    if (err.code === "ENOENT") {
      await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
      await fs.writeFile(DATA_FILE, "[]", "utf8");
      return [];
    }
    throw err;
  }
}

async function writePosts(posts) {
  await fs.writeFile(DATA_FILE, JSON.stringify(posts, null, 2), "utf8");
}

// Ensure upload folder exists
const uploadDir = path.join(__dirname, "public", "uploads");
if (!fsSync.existsSync(uploadDir)) {
  fsSync.mkdirSync(uploadDir, { recursive: true });
}

// Multer config
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/\s+/g, "-");
    cb(null, Date.now() + "-" + safeName);
  },
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/"))
      return cb(new Error("Only image files allowed."));
    cb(null, true);
  },
  limits: { fileSize: 5 * 1024 * 1024 },
});

app.get("/posts", async (req, res) => {
  const posts = await readPosts();
  res.render("posts", { posts });
});

// Create post (image optional)
app.post("/posts", upload.single("image"), async (req, res) => {
  const posts = await readPosts();
  const { title = "", content = "" } = req.body;
  const id = Date.now().toString(); // simple id for learning
  const image = req.file ? `uploads/${req.file.filename}` : null;
  const newPost = {
    id,
    title,
    content,
    image,
    createdAt: new Date().toISOString(),
  };
  posts.unshift(newPost); // newest first
  await writePosts(posts);
  res.redirect("/posts");
});

app.delete("/posts/:id", async (req, res) => {
  const posts = await readPosts();
  const idx = posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).send("Post not found");

  const [deleted] = posts.splice(idx, 1);
  await writePosts(posts);

  if (deleted.image) {
    const imgPath = path.join(__dirname, "public", deleted.image);
    fs.unlink(imgPath).catch(() => {});
  }
  res.redirect("/posts");
});

app.get("/", (req, res) => {
  res.render("index.ejs");
});

app.get("/index", (req, res) => {
  res.render("index.ejs");
});

app.get("/skills", (req, res) => {
  res.render("skills.ejs");
});

app.get("/travel", (req, res) => {
  res.render("travel.ejs");
});

app.get("/contact", (req, res) => {
  res.render("contact.ejs");
});

app.post("/contact", async (req, res) => {
  /* for gmail */
  const { name, email, subject, message } = req.body;

  if (!message || !message.trim()) {
    return res.redirect("/contact?error=1"); // error alert
  }

  try {
    let transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL,
        pass: process.env.PASS,
      },
    });

    await transporter.sendMail({
      from: "email",
      to: process.env.EMAIL,
      subject: `Message from BLOG Web: ${subject}`,
      text: `
      Name: ${name},
      Email: ${email},
      Subject: ${subject},
      Message: ${message}
      `,
    });

    //for whatsapp/sms

    const client = twilio(process.env.ACCOUNT_SID, process.env.ACCOUNT_TOKEN);
    await client.messages.create({
      from: process.env.WHATSAPP_FROM,
      to: process.env.WHATSAPP_TO,
      body: `BLOG Message from ${name}\n Subject: ${subject}\n Message: ${message}`,
    });

    res.redirect("/contact?success=1");
  } catch (err) {
    console.error(err);
    res.redirect("/contact?error=1");
  }
});
app.listen(port, (req, res) => {
  console.log(`server is running on ${port}`);
});
