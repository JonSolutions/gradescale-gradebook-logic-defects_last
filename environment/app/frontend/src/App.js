import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function StudentCard({ student, onDelete, onWithdraw, onAddAssignment, onExcuse }) {
  async function handleAddAssignment(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    await onAddAssignment(student.id, {
      title: fd.get('title'),
      score: fd.get('score'),
      weight: fd.get('weight')
    });
    e.target.reset();
  }

  return (
    <div className="card student-card" data-testid={`student-${student.id}`}>
      <div className="header-row">
        <h3>{student.name}</h3>
        <div>
          <span data-testid={`enrollment-${student.id}`} style={{ marginRight: '10px' }}>
            {student.enrollment}
          </span>
          {student.enrollment === 'Active' && (
            <button
              onClick={() => onWithdraw(student.id)}
              data-testid={`withdraw-${student.id}`}
              style={{ background: '#e67e22', marginRight: '10px' }}
            >
              Withdraw
            </button>
          )}
          <button className="danger" onClick={() => onDelete(student.id)} data-testid={`del-student-${student.id}`}>
            Delete
          </button>
        </div>
      </div>

      <div style={{ marginBottom: '15px', fontSize: '18px' }}>
        <strong data-testid={`grade-${student.id}`}>Final Grade: {student.finalGrade.toFixed(2)}%</strong>{' '}
        <span data-testid={`status-${student.id}`} style={{ marginLeft: '15px' }}>
          ({student.status})
        </span>
      </div>

      <div style={{ marginBottom: '15px' }}>
        {student.assignments.map((a) => (
          <div key={a.id} className="assignment-row">
            <span>
              {a.title} - {a.score}% (Weight: {a.weight}) {a.excused ? ' [EXCUSED]' : ''}
            </span>
            {!a.excused && (
              <button className="danger" onClick={() => onExcuse(student.id, a.id)} data-testid={`excuse-${a.id}`}>
                Excuse
              </button>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={handleAddAssignment} style={{ background: '#f9f9f9', padding: '10px', borderRadius: '4px' }}>
        <input name="title" placeholder="Assignment" required style={{ marginRight: '5px' }} />
        <input name="score" type="number" step="0.01" placeholder="Score %" required style={{ width: '70px', marginRight: '5px' }} />
        <input name="weight" type="number" step="0.1" placeholder="Weight" required style={{ width: '70px', marginRight: '5px' }} />
        <button type="submit" data-testid={`add-assign-${student.id}`}>
          Add
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const [students, setStudents] = useState([]);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const fetchStudents = useCallback(async () => {
    setStudents(await api.getStudents());
  }, []);

  useEffect(() => {
    fetchStudents().catch((e) => setError(e.message));
  }, [fetchStudents]);

  async function handleAddStudent(e) {
    e.preventDefault();
    setError('');
    try {
      await api.addStudent(newName);
      setNewName('');
      await fetchStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteStudent(id) {
    setError('');
    try {
      await api.deleteStudent(id);
      await fetchStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleWithdraw(id) {
    setError('');
    try {
      await api.updateEnrollment(id, 'Withdrawn');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddAssignment(id, payload) {
    setError('');
    try {
      await api.addAssignment(id, payload);
      await fetchStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleExcuse(sId, aId) {
    setError('');
    try {
      await api.excuseAssignment(sId, aId);
      await fetchStudents();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="header">
        <h2>GradeScale Manager</h2>
      </div>

      <div className="main-content">
        {error && (
          <div className="banner banner--error" data-testid="error-banner">
            {error}
          </div>
        )}

        <form
          onSubmit={handleAddStudent}
          style={{ marginBottom: '20px', background: 'white', padding: '15px', borderRadius: '8px' }}
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Student Name"
            required
            style={{ marginRight: '10px' }}
          />
          <button type="submit" data-testid="add-student">
            Add Student
          </button>
        </form>

        {students.map((student) => (
          <StudentCard
            key={student.id}
            student={student}
            onDelete={handleDeleteStudent}
            onWithdraw={handleWithdraw}
            onAddAssignment={handleAddAssignment}
            onExcuse={handleExcuse}
          />
        ))}
      </div>
    </div>
  );
}
