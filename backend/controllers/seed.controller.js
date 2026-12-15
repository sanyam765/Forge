const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const Project = require("../models/project.model");
const Application = require("../models/application.model");
const Team = require("../models/team.model");
const Report = require("../models/report.model");
const Message = require("../models/message.model");
const getJwtSecret = require("../config/jwt");
const { emitPublic, emitToAdmin } = require("../utils/realtime");

// POST /api/seed - Seed realistic demo data for college demonstration (non-production only)
const seedDatabase = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === "production") {
      const error = new Error("Database seeding is disabled in production.");
      error.statusCode = 404;
      return next(error);
    }

    const seedSecret = process.env.DEV_SEED_SECRET;
    const providedSecret = req.headers["x-seed-secret"];
    const hasValidSeedSecret = Boolean(seedSecret && providedSecret && providedSecret === seedSecret);

    if (!hasValidSeedSecret) {
      const authHeader = req.headers.authorization;
      const secret = getJwtSecret();
      if (!authHeader || !authHeader.startsWith("Bearer ") || !secret) {
        const error = new Error("Admin authentication or DEV_SEED_SECRET required to seed database.");
        error.statusCode = 401;
        return next(error);
      }

      let decoded;
      try {
        decoded = jwt.verify(authHeader.split(" ")[1], secret);
      } catch {
        const error = new Error("Invalid or expired token.");
        error.statusCode = 401;
        return next(error);
      }

      if (decoded.purpose) {
        const error = new Error("Complete authentication before accessing seed endpoint.");
        error.statusCode = 401;
        return next(error);
      }

      const caller = await User.findById(decoded.sub || decoded.id).select("role");
      if (!caller || caller.role !== "admin") {
        const error = new Error("Only administrators can seed demo data.");
        error.statusCode = 403;
        return next(error);
      }
    }

    // Clear existing collections safely
    await Promise.all([
      User.deleteMany({}),
      Project.deleteMany({}),
      Application.deleteMany({}),
      Team.deleteMany({}),
      Report.deleteMany({}),
      Message.deleteMany({}),
    ]);

    const passwordHash = await bcrypt.hash("Password123", 10);
    const adminPasswordHash = await bcrypt.hash("Admin123", 10);

    // 1. Create Users
    const usersData = [
      {
        name: "Admin Forge",
        email: "admin@forge.dev",
        password: adminPasswordHash,
        role: "admin",
        college: "Forge Institute of Technology",
        skills: ["System Architecture", "Security", "DevOps"],
        bio: "Forge Platform Administrator.",
      },
      {
        name: "Alex Morgan",
        email: "alex@example.com",
        password: passwordHash,
        role: "student",
        college: "Stanford University",
        skills: ["React", "Node.js", "TypeScript", "WebSocket"],
        bio: "Full-stack developer building real-time developer tooling.",
      },
      {
        name: "Maya Lin",
        email: "maya@example.com",
        password: passwordHash,
        role: "student",
        college: "MIT",
        skills: ["Python", "PyTorch", "FastAPI", "React", "D3.js"],
        bio: "AI researcher interested in health telemetry and bio-sensors.",
      },
      {
        name: "Jordan Rivera",
        email: "jordan@example.com",
        password: passwordHash,
        role: "student",
        college: "UC Berkeley",
        skills: ["Next.js", "PostgreSQL", "AWS S3", "Tailwind CSS"],
        bio: "Frontend engineer and media tech enthusiast.",
      },
      {
        name: "Chen Wei",
        email: "chen@example.com",
        password: passwordHash,
        role: "student",
        college: "Carnegie Mellon",
        skills: ["Python", "Networking", "Flask", "Docker", "Security"],
        bio: "Systems and network security student.",
      },
      {
        name: "Samira Khan",
        email: "samira@example.com",
        password: passwordHash,
        role: "student",
        college: "Georgia Tech",
        skills: ["UI/UX Design", "Figma", "React", "CSS"],
        bio: "Designer turned front-end prototyper.",
      },
    ];

    const users = await User.insertMany(usersData.map((u) => ({ ...u, emailVerified: true })));
    const [admin, alex, maya, jordan, chen, samira] = users;

    // 2. Create Projects
    const p1 = await Project.create({
      title: "DevFlow — Realtime Pair Programming Hub",
      description:
        "A real-time collaborative code editor with live cursor sync, integrated Monaco editor, and low-latency audio for remote student hackathons.",
      category: "Developer Tools",
      requiredSkills: ["React", "WebSocket", "Node.js", "Monaco"],
      requiredRoles: ["Frontend Architect", "Backend Systems", "WebSocket Specialist"],
      maxTeamSize: 4,
      memberCount: 2,
      projectType: "hackathon",
      status: "open",
      deadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      creator: alex._id,
    });

    const p2 = await Project.create({
      title: "HealthPulse — Bio-Metric Intelligence Dashboard",
      description:
        "Visualizes heart-rate variability, sleep stages, and exercise logs from open wearables APIs with predictive burnout alerts.",
      category: "Health & Fitness",
      requiredSkills: ["Python", "FastAPI", "React", "D3.js"],
      requiredRoles: ["Data Scientist", "UI Engineer"],
      maxTeamSize: 3,
      memberCount: 1,
      projectType: "college",
      status: "open",
      deadline: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
      creator: maya._id,
    });

    const p3 = await Project.create({
      title: "PacketLens — Live Network Traffic Inspector",
      description:
        "A student-friendly packet analyzer featuring protocol identification, TLS handshake dissection, and exportable PCAP reports.",
      category: "Cybersecurity",
      requiredSkills: ["Python", "Networking", "Docker", "React"],
      requiredRoles: ["Packet Analyst", "Frontend Dev"],
      maxTeamSize: 4,
      memberCount: 2,
      projectType: "college",
      status: "in-progress",
      deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      creator: chen._id,
    });

    const p4 = await Project.create({
      title: "Recast — Intelligent Audio Transcription Suite",
      description:
        "Automated audio indexing, speech-to-text speaker diarization, and smart chapter generation for college lecture recordings.",
      category: "Education",
      requiredSkills: ["Next.js", "PostgreSQL", "Node.js", "OpenAI"],
      requiredRoles: ["Fullstack Dev", "Audio/AI Engineer"],
      maxTeamSize: 4,
      memberCount: 2,
      projectType: "personal",
      status: "open",
      creator: jordan._id,
    });

    // 3. Create Teams
    await Team.create({
      project: p1._id,
      members: [
        { user: alex._id, role: "Project Lead", joinedAt: new Date() },
        { user: samira._id, role: "UI/UX Lead", joinedAt: new Date() },
      ],
    });

    await Team.create({
      project: p2._id,
      members: [{ user: maya._id, role: "Project Lead", joinedAt: new Date() }],
    });

    await Team.create({
      project: p3._id,
      members: [
        { user: chen._id, role: "Project Lead", joinedAt: new Date() },
        { user: alex._id, role: "Frontend Dev", joinedAt: new Date() },
      ],
    });

    await Team.create({
      project: p4._id,
      members: [
        { user: jordan._id, role: "Project Lead", joinedAt: new Date() },
        { user: samira._id, role: "Fullstack Dev", joinedAt: new Date() },
      ],
    });

    // 4. Create Applications
    await Application.create([
      {
        project: p1._id,
        applicant: maya._id,
        message:
          "I have extensive experience with WebSocket protocols and real-time state syncing in React.",
        requestedRole: "WebSocket Specialist",
        status: "pending",
      },
      {
        project: p2._id,
        applicant: alex._id,
        message:
          "I can build custom interactive D3 charts and modern React dashboards for the metrics.",
        requestedRole: "UI Engineer",
        status: "pending",
      },
      {
        project: p4._id,
        applicant: samira._id,
        message:
          "I’ve designed podcast and media streaming applications and can deliver a clean user experience.",
        requestedRole: "Fullstack Dev",
        status: "accepted",
      },
      {
        project: p3._id,
        applicant: jordan._id,
        message: "Interested in the network telemetry visualization.",
        requestedRole: "Frontend Dev",
        status: "rejected",
      },
    ]);

    // 5. Create Starter Team Chat Messages
    await Message.create([
      {
        project: p1._id,
        sender: alex._id,
        text: "Welcome to DevFlow! Let's finalize the Monaco editor sync schema first.",
      },
      {
        project: p1._id,
        sender: samira._id,
        text: "Sounds good! I pushed the dark-mode toolbar wireframes to our Figma board.",
      },
      {
        project: p3._id,
        sender: chen._id,
        text: "Hey Alex, ready to wire the live packet stream table to the React dashboard?",
      },
    ]);

    emitPublic(req, "projects", { action: "seeded" });
    emitToAdmin(req, "projects", { action: "seeded" });

    res.status(201).json({
      success: true,
      message: "Database seeded successfully with demo users, projects, teams, and applications.",
      demoCredentials: {
        admin: { email: "admin@forge.dev", password: "Admin123" },
        studentAlex: { email: "alex@example.com", password: "Password123" },
        studentMaya: { email: "maya@example.com", password: "Password123" },
        studentJordan: { email: "jordan@example.com", password: "Password123" },
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = seedDatabase;
