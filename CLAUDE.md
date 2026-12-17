# Guidelines for every sprint

1. TDD approach.
2. MVVM.
3. SSOT.
4. DRY.
5. No file may exceed 300 lines of code, unless required by "Single Responsibility Principle (SRP)".
6. Never hardcode strings or colors.
7. Cybersecurity: The codebase must remain 100% secure. Actively prevent and check for security vulnerabilities in every addition or update.
8. Summary containing: what tech debt was incurred during the phase; the exact steps you took to immediately and fully resolve it (no skipping or delaying tech debt); confirmation that the build succeeds and all tests pass. Only after resolving all debt and verifying tests will we move to the next phase.
9. Each new sprint starts in a fresh agent session to prevent context drift. Never reuse one session across sprints.

MVVM in this React app means logic lives in hooks or view-model modules, and components stay presentational.
