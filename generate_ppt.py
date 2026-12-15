import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

# Color Palette (Forge Dark Theme)
BG_COLOR = RGBColor(15, 15, 19)       # #0F0F13
SURFACE_COLOR = RGBColor(26, 26, 34)  # #1A1A22
ACCENT_COLOR = RGBColor(124, 92, 252) # #7C5CFC (Purple)
TEXT_MAIN = RGBColor(240, 237, 230)   # #F0EDE6 (Off-white)
TEXT_MUTED = RGBColor(154, 150, 166)  # #9A96A6 (Subtle gray)
ACCENT_GREEN = RGBColor(52, 211, 153) # #34D399 (Success green)
BORDER_COLOR = RGBColor(42, 42, 56)   # #2A2A38

blank_layout = prs.slide_layouts[6]

def apply_background(slide):
    bg_shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height
    )
    bg_shape.fill.solid()
    bg_shape.fill.fore_color.rgb = BG_COLOR
    bg_shape.line.fill.background()
    return bg_shape

def add_header(slide, title_text, category="FORGE / BACK END ENGINEERING PROJECT"):
    header_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.5), Inches(11.7), Inches(1.1))
    tf = header_box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
    
    p_cat = tf.paragraphs[0]
    p_cat.text = category.upper()
    p_cat.font.size = Pt(11)
    p_cat.font.bold = True
    p_cat.font.color.rgb = ACCENT_COLOR
    p_cat.font.name = "Segoe UI"
    
    p_title = tf.add_paragraph()
    p_title.text = title_text
    p_title.font.size = Pt(28)
    p_title.font.bold = True
    p_title.font.color.rgb = TEXT_MAIN
    p_title.font.name = "Segoe UI"

# ----------------- SLIDE 1: Title -----------------
s1 = prs.slides.add_slide(blank_layout)
apply_background(s1)

tbox = s1.shapes.add_textbox(Inches(1.0), Inches(1.2), Inches(11.3), Inches(5.2))
tf = tbox.text_frame
tf.word_wrap = True

p = tf.paragraphs[0]
p.text = "PROJECT PRESENTATION ON"
p.font.size = Pt(13)
p.font.bold = True
p.font.color.rgb = ACCENT_COLOR
p.font.name = "Segoe UI"
p.space_after = Pt(8)

p = tf.add_paragraph()
p.text = "Forge"
p.font.size = Pt(54)
p.font.bold = True
p.font.color.rgb = TEXT_MAIN
p.font.name = "Segoe UI"
p.space_after = Pt(4)

p = tf.add_paragraph()
p.text = "A Student Collaboration & Team Formation Platform"
p.font.size = Pt(20)
p.font.color.rgb = TEXT_MUTED
p.font.name = "Segoe UI"
p.space_after = Pt(36)

p = tf.add_paragraph()
p.text = "Submitted By:  Tanush Verma  |  [Name 2]  |  [Name 3]  |  [Name 4]"
p.font.size = Pt(13)
p.font.bold = True
p.font.color.rgb = TEXT_MAIN
p.font.name = "Segoe UI"
p.space_after = Pt(4)

p = tf.add_paragraph()
p.text = "Supervised By: [Supervisor Name]"
p.font.size = Pt(13)
p.font.color.rgb = TEXT_MUTED
p.font.name = "Segoe UI"
p.space_after = Pt(8)

p = tf.add_paragraph()
p.text = "Department of Computer Science and Engineering\nChitkara University, Punjab"
p.font.size = Pt(12)
p.font.color.rgb = ACCENT_COLOR
p.font.name = "Segoe UI"

# ----------------- SLIDE 2: Introduction -----------------
s2 = prs.slides.add_slide(blank_layout)
apply_background(s2)
add_header(s2, "Introduction")

# Quote Card
quote_card = s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(1.8), Inches(11.7), Inches(1.3))
quote_card.fill.solid()
quote_card.fill.fore_color.rgb = SURFACE_COLOR
quote_card.line.color.rgb = BORDER_COLOR
qtf = quote_card.text_frame
qtf.word_wrap = True
qp = qtf.paragraphs[0]
qp.text = "“Have a project idea but no one to build it with? Or the skills, but no team to prove them?\nWell… welcome to Forge, where good ideas meet good people and the work becomes proof.”"
qp.font.size = Pt(14)
qp.font.italic = True
qp.font.color.rgb = TEXT_MAIN
qp.font.name = "Segoe UI"
qp.alignment = PP_ALIGN.CENTER

# Main description cards (2 columns)
c1 = s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(3.3), Inches(5.7), Inches(3.6))
c1.fill.solid()
c1.fill.fore_color.rgb = SURFACE_COLOR
c1.line.color.rgb = BORDER_COLOR
tf1 = c1.text_frame
tf1.word_wrap = True
p1 = tf1.paragraphs[0]
p1.text = "The Problem"
p1.font.size = Pt(18)
p1.font.bold = True
p1.font.color.rgb = ACCENT_COLOR
p1.space_after = Pt(10)
p1_sub = tf1.add_paragraph()
p1_sub.text = "• Many students and developers can build applications but struggle to find reliable teammates with the right technical skills.\n\n• Team formation currently happens via scattered group chats with zero skill verification.\n\n• Resumes only list static words without showing actual collaborative contribution."
p1_sub.font.size = Pt(13)
p1_sub.font.color.rgb = TEXT_MUTED

c2 = s2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(6.8), Inches(3.3), Inches(5.7), Inches(3.6))
c2.fill.solid()
c2.fill.fore_color.rgb = SURFACE_COLOR
c2.line.color.rgb = BORDER_COLOR
tf2 = c2.text_frame
tf2.word_wrap = True
p2 = tf2.paragraphs[0]
p2.text = "The Forge Solution"
p2.font.size = Pt(18)
p2.font.bold = True
p2.font.color.rgb = ACCENT_GREEN
p2.space_after = Pt(10)
p2_sub = tf2.add_paragraph()
p2_sub.text = "• Forge brings project discovery, team formation, collaboration, and professional reputation into one developer-focused platform.\n\n• Instead of only listing skills on a profile, users gradually build a record of completed projects and collaboration outcomes.\n\n• Long term, developers don't just discuss ideas — they build real projects together and earn a verifiable record of their work."
p2_sub.font.size = Pt(13)
p2_sub.font.color.rgb = TEXT_MUTED

# ----------------- SLIDE 3: Features Overview -----------------
s3 = prs.slides.add_slide(blank_layout)
apply_background(s3)
add_header(s3, "Features Overview")

features = [
    ("Authentication & Profiles", "Secure accounts and developer identities with skills, college, and roles. Password hashing with bcrypt & session JWT. [Implemented]", ACCENT_GREEN),
    ("Project Creation & Discovery", "Publish collaborative projects specifying required skills & roles. Explore board with live full-text search & technology filters. [Implemented]", ACCENT_GREEN),
    ("Application & Team Formation", "Apply to join projects with role pitches. Project creators review (Accept / Reject) candidates; accepted members form the team. [Implemented]", ACCENT_GREEN),
    ("Team Workspace", "A shared workspace where active teams coordinate. Live roster management implemented; task boards and chat planned. [In Progress]", ACCENT_COLOR),
    ("Matching Engine", "Recommends relevant projects and teammates based on skills, interests, and preferred roles. [Planned]", TEXT_MUTED),
    ("Portfolio & Reputation", "Showcase completed work and contributions. Verified records help establish trust between collaborators. [Planned]", TEXT_MUTED)
]

for idx, (title, desc, tag_color) in enumerate(features):
    col = idx % 3
    row = idx // 3
    x = Inches(0.8 + col * 3.97)
    y = Inches(1.8 + row * 2.6)
    
    card = s3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, Inches(3.75), Inches(2.35))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(15)
    cp.font.bold = True
    cp.font.color.rgb = tag_color
    cp.space_after = Pt(6)
    
    cp2 = ctf.add_paragraph()
    cp2.text = desc
    cp2.font.size = Pt(11.5)
    cp2.font.color.rgb = TEXT_MUTED

# ----------------- SLIDE 4: Technology Stack -----------------
s4 = prs.slides.add_slide(blank_layout)
apply_background(s4)
add_header(s4, "Technology Stack")

stacks = [
    ("Frontend Layer", "React.js (React 19)\n\n• Declarative, component-based UI\n• React Router v7 for client-side navigation\n• ProtectedRoute wrapper for auth guards\n• Vite build tool for rapid development\n• Custom CSS design tokens system\n• Lucide React icons", ACCENT_COLOR),
    ("Backend API Layer", "Node.js & Express.js (v5)\n\n• Asynchronous REST API architecture\n• Modular MVC structure (Routes, Controllers)\n• Custom authMiddleware for JWT verification\n• Centralized error handling middleware\n• CORS cross-origin configuration", ACCENT_GREEN),
    ("Database & Security", "MongoDB Atlas & Tools\n\n• Cloud NoSQL database via Mongoose ODM\n• 4 Core Collections: Users, Projects, Applications, Teams\n• Compound Unique Indexing for data integrity\n• bcrypt (10 rounds password hashing)\n• jsonwebtoken (JWT stateless bearer auth)\n• dotenv (secure environment variables)", ACCENT_COLOR)
]

for idx, (title, content, color) in enumerate(stacks):
    x = Inches(0.8 + idx * 3.97)
    card = s4.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, Inches(1.8), Inches(3.75), Inches(5.0))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(18)
    cp.font.bold = True
    cp.font.color.rgb = color
    cp.space_after = Pt(12)
    
    cp2 = ctf.add_paragraph()
    cp2.text = content
    cp2.font.size = Pt(12.5)
    cp2.font.color.rgb = TEXT_MAIN

# ----------------- SLIDE 5: System Architecture / Workflow -----------------
s5 = prs.slides.add_slide(blank_layout)
apply_background(s5)
add_header(s5, "System Architecture & Workflow")

steps = [
    ("1. Create Developer Profile", "Users create an account with name, email, password, and college. Add verified skills and bio. JWT token is generated and persisted locally in the browser."),
    ("2. Discover or Create Projects", "Developers explore live project cards with skill filters and full-text search, or post new ideas specifying needed roles and max team capacity."),
    ("3. Form a Team & Collaborate", "Candidates apply with customized role pitches. Project creators review applications in their dashboard and accept/reject. Accepted members join the team roster."),
    ("4. Build Portfolio Proof", "Completed projects become evidence of practical experience. Project detail records demonstrate what developers actually designed and built."),
    ("5. Build Reputation (Future)", "Future reputation features can reflect project completion, contribution history via GitHub integration, and peer feedback to guide collaboration decisions.")
]

for idx, (title, desc) in enumerate(steps):
    y = Inches(1.8 + idx * 1.05)
    card = s5.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), y, Inches(11.7), Inches(0.92))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(14)
    cp.font.bold = True
    cp.font.color.rgb = ACCENT_COLOR
    
    cp2 = ctf.add_paragraph()
    cp2.text = desc
    cp2.font.size = Pt(11)
    cp2.font.color.rgb = TEXT_MUTED

# ----------------- SLIDE 6: Data Model (ER Architecture) -----------------
s6 = prs.slides.add_slide(blank_layout)
apply_background(s6)
add_header(s6, "Database Architecture (Active Data Model)")

models = [
    ("User Model", "• _id (PK)\n• name: String\n• email: String (Unique)\n• password: String (bcrypt)\n• role: 'student' | 'admin'\n• college: String\n• skills: [String]\n• bio: String", ACCENT_COLOR),
    ("Project Model", "• _id (PK)\n• title: String (max 120)\n• description: String\n• category: String\n• requiredSkills: [String]\n• requiredRoles: [String]\n• maxTeamSize: Number (2-20)\n• creator: ObjectId (FK -> User)\n• status: 'open' | 'in-progress'", ACCENT_GREEN),
    ("Application Model", "• _id (PK)\n• project: ObjectId (FK)\n• applicant: ObjectId (FK)\n• message: String\n• requestedRole: String\n• status: 'pending' | 'accepted' | 'rejected'\n\n* Compound Unique Index:\n  { project: 1, applicant: 1 }", ACCENT_COLOR),
    ("Team Model", "• _id (PK)\n• project: ObjectId (FK, Unique)\n• members: [\n    {\n      user: ObjectId (FK),\n      role: String,\n      joinedAt: Date\n    }\n  ]\n* Auto-created with creator as Lead", ACCENT_GREEN)
]

for idx, (title, content, color) in enumerate(models):
    x = Inches(0.8 + idx * 2.97)
    card = s6.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, Inches(1.8), Inches(2.8), Inches(4.9))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(16)
    cp.font.bold = True
    cp.font.color.rgb = color
    cp.space_after = Pt(8)
    
    cp2 = ctf.add_paragraph()
    cp2.text = content
    cp2.font.size = Pt(11)
    cp2.font.color.rgb = TEXT_MAIN

# ----------------- SLIDE 7: Benefits & Use Cases -----------------
s7 = prs.slides.add_slide(blank_layout)
apply_background(s7)
add_header(s7, "Benefits & Use Cases")

benefits = [
    ("Finds the Right Teammates", "Helps developers meet peers with complementary skills (e.g. backend engineers meeting frontend or UI designers), so good ideas never stall due to a lack of collaborators."),
    ("Surfaces Meaningful Projects", "Gives people with ideas, and people looking to build, one centralized university platform to find each other and tackle real hackathon or college project opportunities."),
    ("Organizes Team Collaboration", "A centralized team roster with transparent application review replaces unorganized social media chats and keeps everyone coordinated."),
    ("Proves Skills with Real Work", "Completed projects and documented team roles replace a plain list of technologies on a resume with actual collaboration evidence."),
    ("Builds Trust Between Collaborators", "Transparent application pitches and visible member rosters ensure accountability, communication, and mutual commitment across the team.")
]

for idx, (title, desc) in enumerate(benefits):
    y = Inches(1.8 + idx * 1.05)
    card = s7.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), y, Inches(11.7), Inches(0.92))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(14)
    cp.font.bold = True
    cp.font.color.rgb = ACCENT_COLOR
    
    cp2 = ctf.add_paragraph()
    cp2.text = desc
    cp2.font.size = Pt(11)
    cp2.font.color.rgb = TEXT_MUTED

# ----------------- SLIDE 8: Future Scope -----------------
s8 = prs.slides.add_slide(blank_layout)
apply_background(s8)
add_header(s8, "Future Scope")

future_items = [
    ("1. Contribution Verification", "Integration with GitHub Webhooks to measure actual git commits and pull requests per member, creating verifiable proof of contribution."),
    ("2. Realtime Chat & Task Board", "Integrated WebSockets / Socket.io channel communication plus Kanban task boards inside each active project workspace."),
    ("3. Smart Skill Matching Engine", "Automated recommendation engine suggesting open projects to students based on the skill tags on their profile."),
    ("4. Ratings & Reputation System", "Peer teammate reviews upon project completion to reflect reliability, communication, and technical follow-through for campus placements.")
]

for idx, (title, desc) in enumerate(future_items):
    y = Inches(1.8 + idx * 1.3)
    card = s8.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), y, Inches(11.7), Inches(1.15))
    card.fill.solid()
    card.fill.fore_color.rgb = SURFACE_COLOR
    card.line.color.rgb = BORDER_COLOR
    ctf = card.text_frame
    ctf.word_wrap = True
    
    cp = ctf.paragraphs[0]
    cp.text = title
    cp.font.size = Pt(16)
    cp.font.bold = True
    cp.font.color.rgb = ACCENT_GREEN
    cp.space_after = Pt(4)
    
    cp2 = ctf.add_paragraph()
    cp2.text = desc
    cp2.font.size = Pt(12)
    cp2.font.color.rgb = TEXT_MUTED

# ----------------- SLIDE 9: Conclusion & Thank You -----------------
s9 = prs.slides.add_slide(blank_layout)
apply_background(s9)

tbox = s9.shapes.add_textbox(Inches(1.0), Inches(2.0), Inches(11.3), Inches(4.0))
tf = tbox.text_frame
tf.word_wrap = True

p = tf.paragraphs[0]
p.text = "THANK YOU"
p.font.size = Pt(48)
p.font.bold = True
p.font.color.rgb = TEXT_MAIN
p.font.name = "Segoe UI"
p.alignment = PP_ALIGN.CENTER
p.space_after = Pt(12)

p = tf.add_paragraph()
p.text = "Forge — Where Good Ideas Meet Good People."
p.font.size = Pt(18)
p.font.color.rgb = ACCENT_COLOR
p.font.name = "Segoe UI"
p.alignment = PP_ALIGN.CENTER
p.space_after = Pt(28)

p = tf.add_paragraph()
p.text = "Department of Computer Science and Engineering\nChitkara University, Punjab\n\nOpen for Questions & Live Demonstration"
p.font.size = Pt(13)
p.font.color.rgb = TEXT_MUTED
p.font.name = "Segoe UI"
p.alignment = PP_ALIGN.CENTER

output_path = r"c:\Users\omen\Desktop\Forge\Forge_Presentation.pptx"
prs.save(output_path)
print(f"Presentation saved successfully to: {output_path}")
