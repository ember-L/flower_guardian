type AuthClient = {
  request: (config: any) => Promise<any>;
  interceptors: {
    response: {
      use: (
        onFulfilled: (response: any) => any,
        onRejected: (error: any) => any,
      ) => void;
    };
  };
};

// 设备接口遇到过期凭证时，共享一次刷新并仅重放原请求一次。
export function installAuthRetry(
  api: AuthClient,
  refreshAccessToken: () => Promise<boolean>,
  getToken: () => Promise<string | null>,
): void {
  let refreshInFlight: Promise<boolean> | null = null;

  api.interceptors.response.use(
    (response) => response,
    async (error) => {
      const config = error?.config;
      if (error?.response?.status !== 401 || !config || config._flowerAuthRetried) {
        throw error;
      }

      const requestToken = config.headers?.Authorization;
      if (!requestToken) {
        throw error;
      }
      if (!refreshInFlight) {
        refreshInFlight = refreshAccessToken().finally(() => {
          refreshInFlight = null;
        });
      }
      const refreshed = await refreshInFlight;
      const nextToken = refreshed ? await getToken() : null;
      if (!refreshed || !nextToken || `Bearer ${nextToken}` === requestToken) {
        throw error;
      }

      config._flowerAuthRetried = true;
      config.headers = {
        ...config.headers,
        Authorization: `Bearer ${nextToken}`,
      };
      return api.request(config);
    },
  );
}
