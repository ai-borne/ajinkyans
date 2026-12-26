import { deviceDiagnostics } from "@/lib/diagnostics";

// The framework runs this on every page before anything else, so an error while the page starts is reported too.
deviceDiagnostics().watch();
