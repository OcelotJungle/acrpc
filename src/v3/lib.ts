export type Result<T> =
  | {
      success: true;
      data: T;
    }
  | {
      success: false;
      error: Error;
    };

export function trycatch<T>(fn: () => T): Result<T> {
  try {
    return {
      success: true,
      data: fn(),
    };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e : new Error(String(e)),
    };
  }
}

export function trycatchAsync<T>(fn: () => Promise<T>): Promise<Result<T>> {
  return new Promise((resolve) => {
    fn()
      .then((data) => {
        resolve({
          success: true,
          data,
        });
      })
      .catch((error) => {
        resolve({
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        });
      });
  });
}
