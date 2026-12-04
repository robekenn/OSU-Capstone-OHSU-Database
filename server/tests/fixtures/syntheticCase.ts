// A fully filled-in, entirely fictional simulation case for export tests (#58).
// Every name, date, and clinical detail below is invented. It is not based on a
// real patient, learner, faculty member, or OHSU case.

const drug = (name: string, dose: string, route: string, time: string, indication: string) =>
  ({ name, dose, route, time, indication })

export const syntheticCaseContent = {
  generalInformation: {
    campus: 'Synthetic Campus North', discipline: 'Nursing', program: 'Synthetic BSN', course: 'TEST 301',
    learningEnvironment: 'Sim Center', simModality: 'Manikin',
    prebriefingMinutes: '15', scenarioMinutes: '20', debriefingMinutes: '30',
  },
  learningOutcomes: {
    outcomes: ['Synthetic outcome: recognize early signs of a fictional condition'],
    objectives: ['Synthetic objective: obtain a full set of vital signs within 5 minutes', 'Synthetic objective: report using SBAR'],
  },
  patientChart: {
    patientName: 'Pat Example (fictional)', dob: '01/01/1970 (fictional)', allergies: 'Synthetic allergen A',
    height: '170 cm', weight: '70 kg', medicalDiagnosis: 'Synthetic diagnosis', attendingProvider: 'Dr. Fictional Provider',
    historyOfPresentIllness: 'Fictional history, first line.\nFictional history, second line.',
    pastMedicalSurgicalHistory: 'Synthetic past history', socialHistory: 'Synthetic social history',
    homeMedications: [drug('Synthetic med A', '10 mg', 'PO', '0800', 'Example only')],
  },
  orders: {
    codeStatus: 'Full code (synthetic)', diet: 'Synthetic diet', activity: 'Up with assistance',
    nursingOrders: ['Synthetic order: vital signs every 4 hours'], labs: ['Synthetic lab panel'],
    medications: [drug('Synthetic med B', '1 g', 'IV', '1200', 'Example only')],
    callParameters: 'Call if synthetic SpO2 ≥ 99% or ≤ 88%',
  },
  patientDetails: {
    type: ['Manikin', 'Embedded Participant'], manikinDetails: 'Adult, high fidelity', spDetails: 'Not used',
    embeddedParticipantDetails: 'Fictional family member', moulage: 'Synthetic bruise on left arm',
    characterNotes: 'Fictional character notes',
  },
  settingEnvironment: {
    room: ['Medical-Surgical Unit'], roomOther: 'Synthetic step-down room', bedType: 'Hospital Bed',
    props: ['Bedside Table', 'Meal Tray'], settingNotes: 'Synthetic setting notes',
  },
  equipmentSupplies: {
    attachedToPatient: ['ID band', 'O2'], attachedDetails: 'Synthetic: 2 L nasal cannula',
    availableInRoom: ['Suction'], specialtyEquipment: ['Crash cart'], specialtyEquipmentOther: 'Synthetic scale',
    equipmentNotes: 'Synthetic equipment notes',
  },
  simMedications: {
    medications: [{ name: 'Synthetic med C', dose: '5 mL', concentrate: 'Example', route: 'IV', rate: '10 mL/hr' }],
  },
  initialSoftwareSetup: {
    hr: '98', bp: '128/82', rr: '20', o2: '94%', temp: '37.8 °C', waveforms: ['ECG'],
    heart: 'Synthetic: regular', lungs: 'Synthetic: crackles at bases', bowel: 'Synthetic: active',
    miscellaneous: 'Synthetic setup notes',
  },
  roles: {
    participants: [{ role: 'Primary Active Participants', detail: '2' }, { role: 'Observers', detail: '6-10' }],
    patientEmbedded: [{ role: 'Family', detail: 'Played by a fictional volunteer' }],
    educatorsStaff: [{ role: 'Lead Facilitator', detail: 'Fictional faculty member' }],
    guidelines: 'Synthetic role guidelines',
  },
  prebriefingPreparation: {
    requiredSkills: [{ technical: 'Synthetic skill: vital signs', nonTechnical: 'Synthetic skill: teamwork' }],
    curricularActivities: ['Synthetic reading'], supportingDocuments: ['Synthetic protocol'],
  },
  prebriefingGuide: {
    welcome: 'Synthetic welcome', goalsStatement: 'Synthetic goals', logistics: 'Synthetic logistics',
    agenda: [{ agenda: 'Synthetic prebrief', minutes: '15', amTime: '0800', pmTime: '1300' }],
    facultyStaffIntroductions: 'Synthetic introductions', iceBreaker: 'Synthetic ice breaker',
    participantRoleAssignments: 'Synthetic assignments', orientation: 'Synthetic orientation',
    situation: 'Synthetic situation', background: 'Synthetic background',
    assessment: 'Synthetic assessment', recommendation: 'Synthetic recommendation',
  },
  scenarioProgression: {
    grid: [
      { time: '0-5 min', initialCues: 'Synthetic cue', noticingInterpreting: 'Synthetic noticing',
        respondingReflecting: 'Synthetic responding', computerResponse: 'Synthetic response' },
      { time: '5-10 min', initialCues: 'Synthetic cue 2', noticingInterpreting: 'Synthetic noticing 2',
        respondingReflecting: 'Synthetic responding 2', computerResponse: 'Synthetic response 2' },
    ],
    scenarioEnds: 'Synthetic ending',
  },
  debriefing: {
    debriefMinutes: '30', debriefGoal: 'Synthetic debrief goal', keyLearningPoints: 'Synthetic learning points',
    noticingNotes: 'Synthetic noticing notes', interpretingNotes: 'Synthetic interpreting notes',
    respondingNotes: 'Synthetic responding notes', reflectingNotes: 'Synthetic reflecting notes',
  },
  evaluation: {
    learningAssessment: 'Synthetic assessment plan', perspective1: 'Synthetic perspective 1',
    perspective2: 'Synthetic perspective 2',
  },
  spScript: {
    caseTitle: 'Synthetic SP case', roleNames: 'Fictional SP', event: 'Synthetic event', authors: 'Fictional author',
    dateOfRevision: '2026-01-01', briefDescription: 'Synthetic description', scriptIsFor: ['Spouse'],
    learningObjectives: ['Synthetic SP objective'], likelyActions: 'Synthetic actions',
    likelyQuestions: [{ question: 'Synthetic question?', answer: 'Synthetic answer' }],
    assessmentTools: 'Synthetic tools', patientStory: 'Synthetic story', currentConcern: 'Synthetic concern',
    spHistoryOfPresentIllness: 'Synthetic SP history', medicalHistory: 'Synthetic medical history',
    characterFamilyBackground: 'Synthetic background', patientQuestions: 'Synthetic patient questions',
    familyQuestions: 'Synthetic family questions', encounterDirection: 'Synthetic direction',
    reportToLearner: 'Synthetic report', optionalAdditions: 'Synthetic additions',
    comfortWithObjectives: 'Novice', comfortWithSimulation: 'Somewhat', spConcern: 'Mildly concerned/agitated',
    spCooperation: 'Cooperative if their questions/concerns are addressed',
    spInformation: 'Give information freely when asked', openingLine: 'Synthetic opening line',
    spCharacterNotes: 'Synthetic SP notes', knowledgeOfIllness: 'Synthetic knowledge',
    responseToActions: 'Synthetic responses', ifThen: 'Synthetic if/then', manikinPrompts: 'Synthetic prompts',
    propsTaskTrainer: 'Synthetic props', spDecideTogether: 'Synthetic decisions', planToEnd: 'Synthetic plan to end',
  },
}
