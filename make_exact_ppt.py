import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

# Standard PowerPoint Layouts
title_layout = prs.slide_layouts[0]       # Title + Subtitle
content_layout = prs.slide_layouts[1]     # Title + Content placeholder
section_layout = prs.slide_layouts[2]     # Section header

# ----------------- SLIDE 1: Title -----------------
s1 = prs.slides.add_slide(title_layout)
s1.shapes.title.text = "Project Presentation of Back End Engineering Project\nOn\nForge"
tf1 = s1.placeholders[1].text_frame
tf1.text = "Submitted By:\nTanush Verma  |  [Name 2]  |  [Name 3]  |  [Name 4]\n[Roll No.]        |  [Roll No.]  |  [Roll No.]  |  [Roll No.]\n\nSupervised By: [Supervisor name]\nDepartment of Computer Science and Engineering, Chitkara University, Punjab"

# ----------------- SLIDE 2: Introduction -----------------
s2 = prs.slides.add_slide(content_layout)
s2.shapes.title.text = "Introduction"
tf2 = s2.placeholders[1].text_frame
tf2.word_wrap = True

p = tf2.paragraphs[0]
p.text = "“Have a project idea but no one to build it with? Or the skills, but no team to prove them?\nWell… welcome to Forge, where good ideas meet good people and the work becomes proof.”"
p.font.italic = True
p.space_after = Pt(14)

p2 = tf2.add_paragraph()
p2.text = "• Many students and developers can build applications but struggle to find reliable teammates, discover meaningful projects, coordinate their work, and show what they actually contributed."
p2.space_after = Pt(10)

p3 = tf2.add_paragraph()
p3.text = "• Forge brings project discovery, team formation, collaboration, and professional reputation into one developer-focused platform."
p3.space_after = Pt(10)

p4 = tf2.add_paragraph()
p4.text = "• Instead of only listing skills on a profile, users gradually build a record of completed projects and collaboration outcomes."
p4.space_after = Pt(10)

p5 = tf2.add_paragraph()
p5.text = "• Long term, Forge is where developers don't just discuss ideas — they build real projects together and earn a verifiable record of their work."

# ----------------- SLIDE 3: Features Overview -----------------
s3 = prs.slides.add_slide(content_layout)
s3.shapes.title.text = "Features Overview"
tf3 = s3.placeholders[1].text_frame
tf3.word_wrap = True

features_list = [
    ("Authentication & Profiles: ", "Secure accounts and developer identities, with skills, college, and preferred roles. (JWT & bcrypt implemented)"),
    ("Project Creation & Discovery: ", "Find and publish collaborative projects specifying required skills & roles. Explore board with live search and technology filters. (Implemented)"),
    ("Application & Team Formation: ", "Candidates apply with role pitches; creators review in dashboard (Accept / Reject); accepted members automatically join active team roster. (Implemented)"),
    ("Team Workspace: ", "A shared place where teams collaborate, with:\n   - Active Team Roster & Capacity Tracking (Implemented)\n   - Task Board — Organize work and track progress (Planned)\n   - Realtime Chat — Support day-to-day team communication (Planned)\n   - Files & Documentation — Keep project resources organized (Planned)"),
    ("Matching: ", "Recommends relevant projects and teammates based on skills, interests, and roles. (Planned)"),
    ("Portfolio & Reputation: ", "Showcase completed work and contributions; ratings help establish trust between collaborators. (Planned)")
]

for idx, (head, body) in enumerate(features_list):
    p = tf3.paragraphs[0] if idx == 0 else tf3.add_paragraph()
    p.text = "• " + head + body
    p.space_after = Pt(6)

# ----------------- SLIDE 4: Technology Stack -----------------
s4 = prs.slides.add_slide(content_layout)
s4.shapes.title.text = "Technology Stack"
tf4 = s4.placeholders[1].text_frame
tf4.word_wrap = True

tech_items = [
    "Frontend: React.js (React 19, React Router v7, Vite, Lucide Icons)",
    "Backend: Node.js (runtime), Express.js (REST API v5)",
    "Database: MongoDB with Mongoose (Atlas Cloud Deployment)",
    "Authentication & Security: bcrypt (10 salt rounds password hashing), jsonwebtoken (JWT stateless bearer token authentication), dotenv (environment variables), cors (cross-origin resource sharing)"
]

for idx, item in enumerate(tech_items):
    p = tf4.paragraphs[0] if idx == 0 else tf4.add_paragraph()
    p.text = "• " + item
    p.space_after = Pt(14)

# ----------------- SLIDE 5: System Architecture/Workflow -----------------
s5 = prs.slides.add_slide(content_layout)
s5.shapes.title.text = "System Architecture / Workflow"
tf5 = s5.placeholders[1].text_frame
tf5.word_wrap = True

workflow_steps = [
    ("1. Create a Developer Profile: ", "Users create an account and add their technical skills, college name, bio, and preferred roles. Sessions are secured via JWT tokens stored in localStorage."),
    ("2. Discover or Create Projects: ", "Developers explore live project ideas with real-time skill filters, or create projects specifying required skills, team roles, and max capacity."),
    ("3. Form a Team & Collaborate: ", "Developers apply to projects with custom role pitches. Project creators review applications (Accept / Reject) in their dashboard. Accepted members dynamically form the team roster."),
    ("4. Build Portfolio Proof: ", "Completed projects become evidence of practical experience. Project details and contributions help developers demonstrate what they have built."),
    ("5. Build Reputation: ", "Future reputation features can reflect project completion, contribution history, and teammate feedback to guide collaboration decisions.")
]

for idx, (head, body) in enumerate(workflow_steps):
    p = tf5.paragraphs[0] if idx == 0 else tf5.add_paragraph()
    p.text = head + body
    p.space_after = Pt(10)

# ----------------- SLIDE 6: Snippets - Home Page -----------------
s6 = prs.slides.add_slide(content_layout)
s6.shapes.title.text = "Snippets — Home Page"
tf6 = s6.placeholders[1].text_frame
tf6.text = "• Editorial landing page introducing the Forge collaboration method: 'Idea -> Team -> Proof'\n• Real-time navigation state reflecting logged-in user\n• Direct access to explore board and account onboarding"
# Screenshot placeholder
box6 = s6.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), Inches(2.8), Inches(11.3), Inches(4.0))
box6.fill.solid()
box6.fill.fore_color.rgb = RGBColor(240, 240, 245)
box6.line.color.rgb = RGBColor(180, 180, 190)
b_tf6 = box6.text_frame
b_tf6.text = "[ Screenshot: Home Page (localhost:5173/) ]"
b_tf6.paragraphs[0].alignment = PP_ALIGN.CENTER

# ----------------- SLIDE 7: Snippets - Login Page -----------------
s7 = prs.slides.add_slide(content_layout)
s7.shapes.title.text = "Snippets — Login Page"
tf7 = s7.placeholders[1].text_frame
tf7.text = "• Secure authentication interface submitting credentials to /api/auth/login\n• Generates and stores signed JWT token in browser localStorage\n• Client-side validation with real-time error banner handling"
box7 = s7.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), Inches(2.8), Inches(11.3), Inches(4.0))
box7.fill.solid()
box7.fill.fore_color.rgb = RGBColor(240, 240, 245)
box7.line.color.rgb = RGBColor(180, 180, 190)
b_tf7 = box7.text_frame
b_tf7.text = "[ Screenshot: Login Page (localhost:5173/login) ]"
b_tf7.paragraphs[0].alignment = PP_ALIGN.CENTER

# ----------------- SLIDE 8: Snippets - Register Page -----------------
s8 = prs.slides.add_slide(content_layout)
s8.shapes.title.text = "Snippets — Register Page"
tf8 = s8.placeholders[1].text_frame
tf8.text = "• New developer account registration capturing Name, Email, Password, and College\n• Password hashing via bcrypt (10 salt rounds) on the Express backend\n• Live client-side regex validation (length, uppercase, lowercase, numbers, no spaces)"
box8 = s8.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), Inches(2.8), Inches(11.3), Inches(4.0))
box8.fill.solid()
box8.fill.fore_color.rgb = RGBColor(240, 240, 245)
box8.line.color.rgb = RGBColor(180, 180, 190)
b_tf8 = box8.text_frame
b_tf8.text = "[ Screenshot: Register Page (localhost:5173/register) ]"
b_tf8.paragraphs[0].alignment = PP_ALIGN.CENTER

# ----------------- SLIDE 9: Snippets - Dashboard (Project Board) -----------------
s9 = prs.slides.add_slide(content_layout)
s9.shapes.title.text = "Snippets — Dashboard (Project Board)"
tf9 = s9.placeholders[1].text_frame
tf9.text = "• Real-time student mission control aggregating live backend MongoDB metrics\n• Live metric counters: Projects Created, Applications Received, Applications Sent, and Active Teams\n• Quick navigation toolbar and latest collaborative opportunities feed"
box9 = s9.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1.0), Inches(2.8), Inches(11.3), Inches(4.0))
box9.fill.solid()
box9.fill.fore_color.rgb = RGBColor(240, 240, 245)
box9.line.color.rgb = RGBColor(180, 180, 190)
b_tf9 = box9.text_frame
b_tf9.text = "[ Screenshot: Dashboard & Explore Board (localhost:5173/dashboard) ]"
b_tf9.paragraphs[0].alignment = PP_ALIGN.CENTER

# ----------------- SLIDE 10: ER Diagram -----------------
s10 = prs.slides.add_slide(content_layout)
s10.shapes.title.text = "ER Diagram — Active Data Model"
tf10 = s10.placeholders[1].text_frame
tf10.word_wrap = True

er_text = [
    "• User Model: _id (PK), name, email (UK), password (bcrypt), college, skills[], bio, role ('student' | 'admin')",
    "• Project Model: _id (PK), title, description, category, requiredSkills[], requiredRoles[], maxTeamSize, deadline, status, creator (FK -> User)",
    "• Application Model: _id (PK), project (FK -> Project), applicant (FK -> User), requestedRole, message, status ('pending' | 'accepted' | 'rejected')\n   * Compound Unique Index: { project: 1, applicant: 1 } prevents duplicate applications",
    "• Team Model: _id (PK), project (FK -> Project, unique), members: [{ user (FK -> User), role, joinedAt }]\n   * Automatically provisioned upon project creation with creator as Project Lead",
    "• Extended Future Models: Tasks, Messages, Reviews, Notifications"
]

for idx, item in enumerate(er_text):
    p = tf10.paragraphs[0] if idx == 0 else tf10.add_paragraph()
    p.text = item
    p.space_after = Pt(10)

# ----------------- SLIDE 11: Benefits & UseCase -----------------
s11 = prs.slides.add_slide(content_layout)
s11.shapes.title.text = "Benefits & UseCase"
tf11 = s11.placeholders[1].text_frame
tf11.word_wrap = True

benefits = [
    ("Finds the Right Teammates – ", "Helps developers meet people with complementary skills, so good ideas are not stuck for lack of collaborators."),
    ("Surfaces Meaningful Projects – ", "Gives people with ideas, and people looking for work, one place to find each other and real opportunities."),
    ("Organizes Team Collaboration – ", "A shared workspace with roster capacity tracking and application review replaces scattered tools and keeps everyone coordinated."),
    ("Proves Skills with Real Work – ", "Completed projects and verified team roles replace a bare list of technologies on a resume."),
    ("Builds Trust Between Collaborators – ", "Transparent application pitches and teammate history show who communicates well and follows through.")
]

for idx, (head, body) in enumerate(benefits):
    p = tf11.paragraphs[0] if idx == 0 else tf11.add_paragraph()
    p.text = "• " + head + body
    p.space_after = Pt(10)

# ----------------- SLIDE 12: Future Scope -----------------
s12 = prs.slides.add_slide(content_layout)
s12.shapes.title.text = "Future Scope"
tf12 = s12.placeholders[1].text_frame
tf12.word_wrap = True

future_list = [
    ("Contribution Verification: ", "Integration with GitHub Webhooks to measure actual git commits and pull requests per member, creating verifiable proof of contribution."),
    ("Ratings & Reputation System: ", "Reflect project completion, contribution history, and teammate feedback so users can make informed collaboration decisions."),
    ("Smart Matching: ", "Recommend projects and teammates based on skills, interests, and preferred roles."),
    ("Realtime Chat & Notifications: ", "Instant team communication plus timely updates on applications, tasks, and project activity via WebSockets."),
    ("Automatic Portfolio Generation: ", "Turn completed projects and contributions into an exportable showcase of what each developer has built.")
]

for idx, (head, body) in enumerate(future_list):
    p = tf12.paragraphs[0] if idx == 0 else tf12.add_paragraph()
    p.text = "• " + head + body
    p.space_after = Pt(10)

# ----------------- SLIDE 13: Thank You -----------------
s13 = prs.slides.add_slide(title_layout)
s13.shapes.title.text = "Thank You"
tf13 = s13.placeholders[1].text_frame
tf13.text = "Department of Computer Science and Engineering\nChitkara University, Punjab\n\nOpen for Questions & Discussion"

output_path = r"c:\Users\omen\Desktop\Forge\Forge_Project_Presentation.pptx"
prs.save(output_path)
print(f"Standard formatted presentation saved successfully to: {output_path}")
