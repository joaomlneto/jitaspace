import type { AxiosError, AxiosRequestConfig, AxiosResponse } from "axios";
import axios from "axios";

/** zKillboard asks for a name and a project URL, and blocks an empty value. */
const USER_AGENT = "JitaSpace (https://www.jita.space)";

/** Subset of AxiosRequestConfig */
export type RequestConfig<TData = unknown> = Pick<
  AxiosRequestConfig<TData>,
  | "baseURL"
  | "url"
  | "method"
  | "params"
  | "data"
  | "responseType"
  | "signal"
  | "timeout"
  | "headers"
>;

/** Subset of AxiosResponse */
export type ResponseConfig<TData = unknown> = Pick<
  AxiosResponse<TData>,
  "data" | "status" | "statusText" | "headers"
>;

export type ResponseErrorConfig<TError = unknown> = AxiosError<TError>;

export const client = <TData, _TError = unknown, TVariables = unknown>(
  config: RequestConfig<TVariables>,
): Promise<ResponseConfig<TData>> =>
  axios.request<TData, AxiosResponse<TData>, TVariables>({
    ...config,
    headers: { "User-Agent": USER_AGENT, ...config.headers },
  });

export type Client = typeof client;

export default client;
