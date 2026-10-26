const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function addStudent(request, name) {
  const resp = await request.post(`${BACKEND}/api/students`, { data: { name } });
  expect(resp.ok(), `adding student "${name}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can add a student to the roster', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('student');
  await page.fill('input[placeholder="Student Name"]', uId);
  // This test checks the add-student functionality itself, independent
  // of whatever the header/form layout looks like. A coordinate-based
  // click (even with force: true) still gets routed by the browser's own
  // hit-testing to whatever is visually on top at that point -- the
  // fixed header, when D6 is present -- so a layout defect elsewhere
  // would block a P2P test that isn't about layout at all. Triggering
  // the click via JS bypasses hit-testing and calls the handler directly.
  await page.locator('[data-testid="add-student"]').evaluate((el) => el.click());
  await expect(page.locator('.main-content')).toContainText(uId);
});

test('[F2P][D1] a grade of exactly 60 is marked Passing, not Failing', async ({ request }) => {
  const student = await addStudent(request, uniqueId('d1-boundary'));

  const resp = await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Midterm', score: 60, weight: 1 }
  });
  const updated = await resp.json();
  writeJson('d1_student.json', updated);

  expect(updated.finalGrade, 'a single assignment scored exactly 60 should give a final grade of 60').toBe(60);
  expect(updated.status, 'a final grade of exactly 60 must count as Passing, not Failing').toBe('Passing');
});

test('[F2P][D2] an excused assignment\'s weight is excluded from the grade divisor', async ({ request }) => {
  const student = await addStudent(request, uniqueId('d2-excused'));

  await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Midterm', score: 60, weight: 1 }
  });
  const quizResp = await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Quiz', score: 0, weight: 1 }
  });
  const withQuiz = await quizResp.json();
  const quizId = withQuiz.assignments.find((a) => a.title === 'Quiz').id;

  const excuseResp = await request.put(`${BACKEND}/api/students/${student.id}/assignments/${quizId}/excuse`);
  const excused = await excuseResp.json();
  writeJson('d2_student.json', excused);

  expect(
    excused.finalGrade,
    'excusing a zero-score assignment must remove its weight from the divisor too, holding the grade at 60'
  ).toBe(60);
});

test('[F2P][D3] withdrawing a student instantly updates the enrollment label', async ({ request, page }) => {
  const student = await addStudent(request, uniqueId('d3-stale'));

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const enrollmentLabel = page.getByTestId(`enrollment-${student.id}`);
  await expect(enrollmentLabel).toContainText('Active');

  await page.getByTestId(`withdraw-${student.id}`).click();

  await expect(
    enrollmentLabel,
    'the enrollment label must update immediately after withdrawing, without a page reload'
  ).toContainText('Withdrawn', { timeout: 8000 });
});

test('[F2P][D4] deleting a student successfully removes them from the roster', async ({ request, page }) => {
  const student = await addStudent(request, uniqueId('d4-delete'));

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const deleteButton = page.getByTestId(`del-student-${student.id}`);
  await deleteButton.waitFor({ state: 'attached', timeout: 10000 });
  await deleteButton.click();

  await expect(page.getByTestId(`student-${student.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/students`);
  const data = await listRes.json();
  const found = data.find((s) => s.id === student.id);
  writeJson('d4_student_after.json', found);

  expect(found, 'the delete route must correctly coerce the ID and actually remove the student').toBeUndefined();
});

test('[F2P][D5] rapid double-clicking Add only creates one assignment', async ({ page, request }) => {
  const student = await addStudent(request, uniqueId('d5-race'));

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const card = page.getByTestId(`student-${student.id}`);
  await card.locator('input[name="title"]').fill('Homework 1');
  await card.locator('input[name="score"]').fill('85');
  await card.locator('input[name="weight"]').fill('1');

  const addButton = page.getByTestId(`add-assign-${student.id}`);
  await addButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first submission already
  // completed, which would pass vacuously either way.
  await addButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/students`);
  const data = await res.json();
  const found = data.find((s) => s.id === student.id);
  writeJson('d5_assignments.json', found.assignments);

  expect(found.assignments.length, 'a rapid double-click on Add must not create the same assignment twice').toBe(1);
});

test('[F2P][D6] the fixed header does not cover the Add Student form', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

  const headerBox = await page.locator('.header').boundingBox();
  const formBox = await page.locator('form').first().boundingBox();
  writeJson('d6_boxes.json', { headerBox, formBox });

  expect(
    formBox.y,
    'the Add Student form must not be covered by the fixed header -- it should start below it'
  ).toBeGreaterThanOrEqual(headerBox.y + headerBox.height);
});

test('[F2P][D7] weighted grade calculations do not drop pennies due to float drift', async ({ request }) => {
  const student = await addStudent(request, uniqueId('d7-float'));

  // A single assignment scored 19.99 evaluates to 1998.9999999999998 in
  // floating point once multiplied out to hundredths, not a clean 1999 --
  // flooring that silently drops a cent, while rounding recovers 19.99.
  const resp = await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Essay', score: 19.99, weight: 1 }
  });
  const updated = await resp.json();
  writeJson('d7_student.json', updated);

  expect(updated.finalGrade, 'a single assignment scored 19.99 must give a final grade of 19.99, not 19.98').toBe(
    19.99
  );
});

test('[P2P] a normal weighted average across two assignments calculates correctly', async ({ request }) => {
  const student = await addStudent(request, uniqueId('p2p-weighted'));

  await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Homework', score: 100, weight: 1 }
  });
  const resp = await request.post(`${BACKEND}/api/students/${student.id}/assignments`, {
    data: { title: 'Final', score: 80, weight: 3 }
  });
  const updated = await resp.json();

  // (100*1 + 80*3) / 4 = 85
  expect(updated.finalGrade, 'a weighted average across two assignments should calculate correctly').toBe(85);
});
