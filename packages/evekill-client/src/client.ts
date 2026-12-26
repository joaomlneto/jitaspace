import type { AxiosError, AxiosRequestConfig, AxiosResponse } from "axios";
import axios from "axios";

/** EVE-KILL requires a User-Agent naming the application and its operator. */
const USER_AGENT = "JitaSpace (https://www.jita.space)";

export type RequestConfig<TData = unknown> = AxiosRequestConfig<TData>;
export type ResponseConfig<TData = unknown> = AxiosResponse<TData>;
export type ResponseErrorConfig<TError = unknown> = AxiosError<TError>;

/** The request function behind every generated operation. */
export const client = <TData, _TError = unknown, TVariables = unknown>(
  config: RequestConfig<TVariables>,
): Promise<ResponseConfig<TData>> =>
  axios.request({
    ...config,
    headers: { "User-Agent": USER_AGENT, ...config.headers },
  });

export type Client = typeof client;

export default client;
