import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The API database tests (case-filters, case-export-db) each reset the schema
    // of the one TEST_DATABASE_URL database, which CI now sets. Run test files one
    // at a time so they never wipe each other's data mid-run.
    fileParallelism: false,
  },
})
