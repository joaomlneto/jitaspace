import type { AxiosError, AxiosRequestConfig, AxiosResponse } from "axios";
import axios from "axios";

/**
 * CCP's SDE over HTTP, at whatever release is current. `latest` redirects to
 * the release itself, whose files are served immutable, so a record is
 * downloaded once per release. CORS is open, so browsers read it directly.
 *
 * See https://developers.eveonline.com/blog/the-sde-over-http-static-data-dynamically
 */
export const SDE_BASE_URL = "https://sde.evetech.net/tranquility/latest";

/** Where every release lives, `latest` and the dated ones. */
export const SDE_ROOT_URL = "https://sde.evetech.net/tranquility";

/**
 * Browsers will not let a page set User-Agent; on the server it identifies us
 * to CCP like every other EVE request this project makes.
 */
export const SERVER_USER_AGENT = "JitaSpace (https://www.jita.space)";

export const sdeAxios = axios.create({
  baseURL: SDE_BASE_URL,
  headers:
    typeof window === "undefined" ? { "User-Agent": SERVER_USER_AGENT } : {},
});

/** The request Kubb's generated functions make (a subset of axios'). */
export interface RequestConfig<TData = unknown> {
  baseURL?: string;
  url?: string;
  method?: "GET" | "PUT" | "PATCH" | "POST" | "DELETE" | "OPTIONS" | "HEAD";
  params?: unknown;
  data?: TData | FormData;
  responseType?: AxiosRequestConfig["responseType"];
  signal?: AbortSignal;
  headers?: AxiosRequestConfig["headers"];
}

/** The response Kubb's generated functions read (a subset of axios'). */
export interface ResponseConfig<TData = unknown> {
  data: TData;
  status: number;
  statusText: string;
  headers: AxiosResponse["headers"];
}

export type ResponseErrorConfig<TError = unknown> = AxiosError<TError>;

export type Client = <TData = unknown, _TError = unknown, TVariables = unknown>(
  config: RequestConfig<TVariables>,
) => Promise<ResponseConfig<TData>>;

/**
 * The request function behind every generated `get<Table>Record`. A key the
 * table does not have rejects with an axios error carrying status 404.
 */
const client: Client = async <TData, _TError = unknown, TVariables = unknown>(
  config: RequestConfig<TVariables>,
): Promise<ResponseConfig<TData>> => {
  const response = await sdeAxios.request<TData>(config);
  return {
    data: response.data,
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  };
};

export default client;
