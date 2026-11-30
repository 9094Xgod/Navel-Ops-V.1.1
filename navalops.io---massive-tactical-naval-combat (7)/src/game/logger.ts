/**
 * Tactical Diagnostics & Error Logging Subsystem
 */

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  source?: string;
}

class DiagnosticsLogger {
  private logs: LogEntry[] = [];
  private listeners: Set<(logs: LogEntry[]) => void> = new Set();
  private maxLogs: number = 60;
  private initialized: boolean = false;

  constructor() {
    this.init();
  }

  public init() {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    // Capture standard unhandled window errors
    window.addEventListener('error', (event: ErrorEvent) => {
      this.addLog('error', `${event.message} (${event.filename}:${event.lineno})`, 'RuntimeError');
    });

    // Capture unhandled promise rejections
    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
      this.addLog('error', `Unhandled Promise: ${reason}`, 'PromiseError');
    });

    // Intercept console.error & console.warn cleanly
    const origError = console.error;
    const origWarn = console.warn;

    console.error = (...args: any[]) => {
      origError.apply(console, args);
      const text = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
      this.addLog('error', text, 'console.error');
    };

    console.warn = (...args: any[]) => {
      origWarn.apply(console, args);
      const text = args.map(a => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ');
      this.addLog('warn', text, 'console.warn');
    };

    // Initial system startup log
    this.addLog('info', 'NavalOps.io Tactical Simulation Diagnostics online.', 'SystemInit');
  }

  public addLog(level: LogEntry['level'], message: string, source?: string) {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      level,
      message,
      source,
    };

    this.logs = [entry, ...this.logs].slice(0, this.maxLogs);
    this.notify();
  }

  public getLogs(): LogEntry[] {
    return this.logs;
  }

  public clearLogs() {
    this.logs = [];
    this.notify();
  }

  public subscribe(listener: (logs: LogEntry[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.logs);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        listener(this.logs);
      } catch {
        // Safe listener failure isolation
      }
    }
  }
}

export const diagnosticsLogger = new DiagnosticsLogger();
