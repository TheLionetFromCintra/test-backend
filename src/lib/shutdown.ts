interface ShutdownLogger {
  info: (context: object, message: string) => void;
  error: (context: unknown, message: string) => void;
}

export const onShutdown = (log: ShutdownLogger, cleanup: () => Promise<unknown>): void => {
  let shuttingDown = false;

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      if (shuttingDown) {
        return;
      }

      shuttingDown = true;
      log.info({ signal }, 'shutting down');

      cleanup().then(
        () => process.exit(0),
        (error: unknown) => {
          log.error(error, 'error during shutdown');
          process.exit(1);
        },
      );
    });
  }
};
