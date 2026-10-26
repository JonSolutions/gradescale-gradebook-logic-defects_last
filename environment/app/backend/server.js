const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let students = [];
let nextStudentId = 1;
let nextAssignmentId = 1;

function findStudent(id) {
  return students.find((s) => s.id === id) || null;
}

function enrichStudent(student) {
  let totalScore = 0;
  let totalWeight = 0;
  student.assignments.forEach((a) => {
    if (!a.excused) {
      totalScore += a.score * a.weight;
    }
    totalWeight += a.weight;
  });

  let finalGrade = 0;
  if (totalWeight > 0) {
    finalGrade = Math.floor((totalScore / totalWeight) * 100) / 100;
  }

  const status = finalGrade > 60 ? 'Passing' : 'Failing';

  return { ...student, finalGrade, status };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/students', (req, res) => {
  res.json(students.map(enrichStudent));
});

app.post('/api/students', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }
  const student = { id: nextStudentId++, name, enrollment: 'Active', assignments: [] };
  students.push(student);
  res.status(201).json(enrichStudent(student));
});

app.delete('/api/students/:id', (req, res) => {
  const id = req.params.id;
  const index = students.findIndex((s) => s.id === id);
  if (index === -1) {
    return res.status(404).json({ error: `no student with id ${id}` });
  }
  students.splice(index, 1);
  res.status(200).json({ deleted: true, id });
});

app.put('/api/students/:id/enrollment', (req, res) => {
  const id = Number(req.params.id);
  const student = findStudent(id);
  if (!student) {
    return res.status(404).json({ error: `no student with id ${id}` });
  }
  const enrollment = typeof req.body.enrollment === 'string' ? req.body.enrollment.trim() : '';
  if (!enrollment) {
    return res.status(400).json({ error: 'enrollment status is required' });
  }
  student.enrollment = enrollment;
  res.status(200).json(enrichStudent(student));
});

app.post('/api/students/:id/assignments', (req, res) => {
  const id = Number(req.params.id);
  const student = findStudent(id);
  if (!student) {
    return res.status(404).json({ error: `no student with id ${id}` });
  }
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const score = Number(req.body.score);
  const weight = Number(req.body.weight);
  if (!title || !Number.isFinite(score) || !Number.isFinite(weight) || weight <= 0) {
    return res.status(400).json({ error: 'title, a numeric score, and a positive weight are required' });
  }
  const assignment = { id: nextAssignmentId++, title, score, weight, excused: false };
  student.assignments.push(assignment);
  res.status(201).json(enrichStudent(student));
});

app.put('/api/students/:sId/assignments/:aId/excuse', (req, res) => {
  const sId = Number(req.params.sId);
  const aId = Number(req.params.aId);
  const student = findStudent(sId);
  if (!student) {
    return res.status(404).json({ error: `no student with id ${sId}` });
  }
  const assignment = student.assignments.find((a) => a.id === aId);
  if (!assignment) {
    return res.status(404).json({ error: `no assignment with id ${aId}` });
  }
  assignment.excused = true;
  res.status(200).json(enrichStudent(student));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`GradeScale backend listening on port ${PORT}`);
});

module.exports = app;
