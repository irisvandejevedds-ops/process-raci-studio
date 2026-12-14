// Starting points for a new process.
import sample from './sample.raci.json'
import { slug, tidy } from './model'
import type { ProcessFile } from './types'

export interface Template { id: string; label: string; description: string; build: (name: string) => ProcessFile }

const head = (name: string) => ({ schemaVersion: 1 as const, id: slug(name, 'process'), name })

export const TEMPLATES: Template[] = [
  {
    id: 'blank',
    label: 'Blank',
    description: 'A start, one step and an end in a single lane, with one role.',
    build: (name) =>
      tidy({
        ...head(name),
        roles: [{ id: 'owner', name: 'Owner' }],
        lanes: [{ id: 'team', name: 'Team', roles: ['owner'] }],
        nodes: [
          { id: 'start', type: 'start', label: 'Start', lane: 'team' },
          { id: 'first-step', type: 'task', label: 'First step', lane: 'team', raci: { R: ['owner'], A: ['owner'] } },
          { id: 'end', type: 'end', label: 'Done', lane: 'team' },
        ],
        edges: [
          { id: 'e1', source: 'start', target: 'first-step' },
          { id: 'e2', source: 'first-step', target: 'end' },
        ],
      }),
  },
  {
    id: 'approval',
    label: 'Approval',
    description: 'Someone asks, someone decides, with a yes and a no path.',
    build: (name) =>
      tidy({
        ...head(name),
        roles: [{ id: 'requester', name: 'Requester' }, { id: 'approver', name: 'Approver' }],
        lanes: [{ id: 'requester', name: 'Requester', roles: ['requester'] }, { id: 'approver', name: 'Approver', roles: ['approver'] }],
        nodes: [
          { id: 'raised', type: 'start', label: 'Need arises', lane: 'requester' },
          { id: 'submit', type: 'task', label: 'Submit request', lane: 'requester', raci: { R: ['requester'], A: ['requester'], I: ['approver'] } },
          { id: 'review', type: 'task', label: 'Review request', lane: 'approver', raci: { R: ['approver'], A: ['approver'], C: ['requester'] } },
          { id: 'approved', type: 'decision', label: 'Approved?', lane: 'approver' },
          { id: 'carry-out', type: 'task', label: 'Carry out request', lane: 'requester', raci: { R: ['requester'], A: ['requester'], I: ['approver'] } },
          { id: 'tell', type: 'task', label: 'Explain the decision', lane: 'approver', raci: { R: ['approver'], A: ['approver'], I: ['requester'] } },
          { id: 'done', type: 'end', label: 'Done', lane: 'requester' },
          { id: 'closed', type: 'end', label: 'Closed', lane: 'approver' },
        ],
        edges: [
          { id: 'e1', source: 'raised', target: 'submit' },
          { id: 'e2', source: 'submit', target: 'review' },
          { id: 'e3', source: 'review', target: 'approved' },
          { id: 'e4', source: 'approved', target: 'carry-out', label: 'Yes' },
          { id: 'e5', source: 'approved', target: 'tell', label: 'No' },
          { id: 'e6', source: 'carry-out', target: 'done' },
          { id: 'e7', source: 'tell', target: 'closed' },
        ],
      }),
  },
  {
    id: 'incident',
    label: 'Incident response',
    description: 'Report, triage, fix or work around, confirm. Three lanes and a severity decision.',
    build: (name) =>
      tidy({
        ...head(name),
        roles: [
          { id: 'reporter', name: 'Reporter' },
          { id: 'support', name: 'Support lead', department: 'Support' },
          { id: 'engineer', name: 'On-call engineer', department: 'Engineering' },
        ],
        lanes: [
          { id: 'reporter', name: 'Reporter', roles: ['reporter'] },
          { id: 'support', name: 'Support', roles: ['support'] },
          { id: 'engineering', name: 'Engineering', roles: ['engineer'] },
        ],
        nodes: [
          { id: 'noticed', type: 'start', label: 'Problem noticed', lane: 'reporter' },
          { id: 'report', type: 'task', label: 'Report incident', lane: 'reporter', raci: { R: ['reporter'], A: ['reporter'], I: ['support'] } },
          { id: 'triage', type: 'task', label: 'Triage and rate severity', lane: 'support', raci: { R: ['support'], A: ['support'], I: ['reporter'] } },
          { id: 'severe', type: 'decision', label: 'Severe?', lane: 'support' },
          { id: 'escalate', type: 'task', label: 'Escalate to engineering', lane: 'engineering', raci: { R: ['engineer'], A: ['support'], I: ['reporter'] } },
          { id: 'fix', type: 'task', label: 'Fix and verify', lane: 'engineering', raci: { R: ['engineer'], A: ['engineer'], C: ['support'] } },
          { id: 'workaround', type: 'task', label: 'Resolve with a workaround', lane: 'support', raci: { R: ['support'], A: ['support'], C: ['reporter'] } },
          { id: 'confirm', type: 'task', label: 'Confirm with reporter', lane: 'support', raci: { R: ['support'], A: ['support'], C: ['reporter'] } },
          { id: 'closed', type: 'end', label: 'Closed', lane: 'reporter' },
        ],
        edges: [
          { id: 'e1', source: 'noticed', target: 'report' },
          { id: 'e2', source: 'report', target: 'triage' },
          { id: 'e3', source: 'triage', target: 'severe' },
          { id: 'e4', source: 'severe', target: 'escalate', label: 'Yes' },
          { id: 'e5', source: 'severe', target: 'workaround', label: 'No' },
          { id: 'e6', source: 'escalate', target: 'fix' },
          { id: 'e7', source: 'fix', target: 'confirm' },
          { id: 'e8', source: 'workaround', target: 'confirm' },
          { id: 'e9', source: 'confirm', target: 'closed' },
        ],
      }),
  },
  {
    id: 'invoice',
    label: 'Invoice approval (sample)',
    description: 'The sample that comes with the app: finance, legal and an ERP system.',
    build: (name) => ({ ...(structuredClone(sample) as ProcessFile), ...head(name) }),
  },
]

export const SAMPLE_NAME = 'invoice-approval.raci.json'
export const sampleFile = () => structuredClone(sample) as ProcessFile
