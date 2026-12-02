import React from 'react'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import InstructorSetupPage, { AddInstructorPage } from '../src/pages/InstructorSetupPage'
import SignInPage from '../src/pages/SignInPage'

test('login offers invitation-only setup without an open signup form', () => {
  const html = renderToStaticMarkup(<MemoryRouter><SignInPage /></MemoryRouter>)
  assert.match(html, /href="\/setup-account"/)
  assert.match(html, /Set up account/)
})
test('setup requires inbox verification before collecting a name or password', () => {
  const html = renderToStaticMarkup(<MemoryRouter><InstructorSetupPage /></MemoryRouter>)
  assert.match(html, /Set up account/)
  assert.match(html, /type="email"/)
  assert.match(html, /emailed invitation/)
  assert.doesNotMatch(html, /type="password"/)
})
test('instructor invitation form has a labelled email and no role controls', () => {
  const html = renderToStaticMarkup(<MemoryRouter><AddInstructorPage /></MemoryRouter>)
  assert.match(html, /for="invite-email"/)
  assert.match(html, /Send invitation/)
  assert.doesNotMatch(html, /<select/)
})
