const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');

const User = require('./models/user.model');
const Project = require('./models/project.model');
const Application = require('./models/application.model');
const Team = require('./models/team.model');
const loginUser = require('./services/login.service');

async function testCompleteJourney() {
  await mongoose.connect(process.env.conn);
  console.log('✓ Connected to MongoDB');

  // 1. Test Login
  const alexAuth = await loginUser('alex@example.com', 'Password123');
  console.log('✓ Alex logged in successfully. User ID:', alexAuth.user._id);

  const mayaAuth = await loginUser('maya@example.com', 'Password123');
  console.log('✓ Maya logged in successfully. User ID:', mayaAuth.user._id);

  // 2. Test Project Creation
  const newProject = await Project.create({
    title: 'Autonomous Drone Navigation System',
    description: 'Developing vision-based navigation for collegiate robotics competition.',
    category: 'AI & Machine Learning',
    requiredSkills: ['Python', 'OpenCV', 'PyTorch', 'ROS'],
    requiredRoles: ['Computer Vision Engineer', 'Embedded Systems'],
    maxTeamSize: 3,
    projectType: 'college',
    creator: alexAuth.user._id,
  });

  const newTeam = await Team.create({
    project: newProject._id,
    members: [{ user: alexAuth.user._id, role: 'Project Lead', joinedAt: new Date() }],
  });
  console.log('✓ Created new project & team:', newProject.title);

  // 3. Test Application Submission
  const app = await Application.create({
    project: newProject._id,
    applicant: mayaAuth.user._id,
    message: 'I have built stereo-depth models in PyTorch and want to integrate them with ROS.',
    requestedRole: 'Computer Vision Engineer',
    status: 'pending',
  });
  console.log('✓ Maya applied to project. Status:', app.status);

  // 4. Test Application Acceptance & Team Integration
  newTeam.members.push({
    user: mayaAuth.user._id,
    role: app.requestedRole,
    joinedAt: new Date(),
  });
  await newTeam.save();

  app.status = 'accepted';
  await app.save();
  console.log('✓ Alex accepted application. New team members count:', newTeam.members.length);

  // 5. Verify Team Population
  const populatedTeam = await Team.findById(newTeam._id)
    .populate('members.user', 'name email college skills')
    .populate('project', 'title');

  console.log(
    '✓ Team members now:',
    populatedTeam.members.map((m) => `${m.user.name} (${m.role})`)
  );

  // Clean up test project and application
  await Promise.all([
    Project.findByIdAndDelete(newProject._id),
    Team.findByIdAndDelete(newTeam._id),
    Application.findByIdAndDelete(app._id),
  ]);
  console.log('✓ Test cleanup complete. All Phase 1-3 database flows verified!');

  await mongoose.disconnect();
  process.exit(0);
}

testCompleteJourney().catch((err) => {
  console.error('✗ Flow test failed:', err);
  process.exit(1);
});
