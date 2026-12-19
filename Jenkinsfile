// Jenkins pipeline for the BondVerse PrimaryLoanAutomation (Playwright + TypeScript) suite.
//
// Prerequisites in Jenkins (one-time):
//   1. NodeJS plugin + a Node tool named 'node' (Manage Jenkins > Tools). If Node is already on the
//      agent's PATH, delete the `tools { }` block below.
//   2. A "Username with password" credential (Manage Jenkins > Credentials) holding the SIT login,
//      with ID  bondverse-sit  (username = e.g. kiran.p, password = that user's SIT password).
//      Credentials are injected at run time - they are NOT read from .env, which stays local-only.
//   3. For the HTML report link: the "HTML Publisher" plugin (otherwise the report is still archived).
//
// Steps assume a WINDOWS agent (uses `bat`), matching this environment. For a Linux agent, swap each
// `bat` for `sh` and add `--with-deps` to the playwright install.

pipeline {
  agent any

  options {
    timeout(time: 60, unit: 'MINUTES')   // whole run cap (test itself is capped at 10 min in config)
    disableConcurrentBuilds()            // the suite creates REAL loans on SIT - never run two at once
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  parameters {
    booleanParam(name: 'HEADLESS', defaultValue: true,
      description: 'Run with no visible browser window (recommended on CI agents).')
    choice(name: 'TRANCHE_MODE', choices: ['complete', 'defect'],
      description: 'complete = fill+confirm all 11 tranche sub-tabs; defect = D-16 SaveTranche 406/400 regression.')
    string(name: 'TRANCHE_COUNT', defaultValue: '8', description: 'Number of tranches (split the sanctioned amount).')
    string(name: 'BORROWER_QUERY', defaultValue: 'MANBA', description: 'Borrower search text.')
    string(name: 'BORROWER_NAME', defaultValue: 'MANBA FINANCE LIMITED', description: 'Exact borrower name to pick.')
  }

  environment {
    BASE_URL      = 'https://sit-f1-bondverse.akgroup.co.in/'
    CI            = 'true'
    HEADLESS      = "${params.HEADLESS}"
    TRANCHE_MODE  = "${params.TRANCHE_MODE}"
    TRANCHE_COUNT = "${params.TRANCHE_COUNT}"
    BORROWER_QUERY = "${params.BORROWER_QUERY}"
    BORROWER_NAME  = "${params.BORROWER_NAME}"
  }

  tools { nodejs 'node' }   // remove this line if Node is already on the agent PATH

  stages {
    stage('Checkout')      { steps { checkout scm } }

    stage('Install deps')  { steps { bat 'npm ci' } }

    stage('Install Chrome') { steps { bat 'npx playwright install chrome' } }

    stage('Test') {
      steps {
        // Bind the SIT login into LOGIN_USER / LOGIN_PASS only for this step; the password is masked
        // in the console log. `npm test` runs `pretest` first (generates the 3 required PDFs).
        withCredentials([usernamePassword(credentialsId: 'bondverse-sit',
                                          usernameVariable: 'LOGIN_USER',
                                          passwordVariable: 'LOGIN_PASS')]) {
          bat 'npm test'
        }
      }
    }
  }

  post {
    always {
      junit testResults: 'test-results/junit.xml', allowEmptyResults: true
      publishHTML(target: [reportName: 'Playwright Report', reportDir: 'playwright-report',
                           reportFiles: 'index.html', keepAll: true,
                           alwaysLinkToLastBuild: true, allowMissing: true])
      archiveArtifacts artifacts: 'playwright-report/**, test-results/**',
                       allowEmptyArchive: true, fingerprint: false
    }
  }
}
