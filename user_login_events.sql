--
-- PostgreSQL database dump
--

\restrict kHC5qUXzt7ZxiHXCahp1qQOKaUy2l7Hqx5G8psgRGFTj7M9SfSjOeoTsrq8MQK6

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: user_login_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_login_events (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    logged_in_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.user_login_events OWNER TO postgres;

--
-- Name: user_login_events_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.user_login_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_login_events_id_seq OWNER TO postgres;

--
-- Name: user_login_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.user_login_events_id_seq OWNED BY public.user_login_events.id;


--
-- Name: user_login_events id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_login_events ALTER COLUMN id SET DEFAULT nextval('public.user_login_events_id_seq'::regclass);


--
-- Data for Name: user_login_events; Type: TABLE DATA; Schema: public; Owner: postgres
--

COPY public.user_login_events (id, user_id, logged_in_at) FROM stdin;
1	6b891e31-0e12-42b0-87c4-f120995e6424	2026-11-20 22:18:17.811726+01
2	6b891e31-0e12-42b0-87c4-f120995e6424	2026-11-23 14:19:08.600126+01
3	39b477b1-2729-441d-9454-59af1429a86c	2026-11-23 19:32:44.109178+01
4	6b891e31-0e12-42b0-87c4-f120995e6424	2026-11-23 19:35:52.041119+01
\.


--
-- Name: user_login_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: postgres
--

SELECT pg_catalog.setval('public.user_login_events_id_seq', 4, true);


--
-- Name: user_login_events user_login_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_login_events
    ADD CONSTRAINT user_login_events_pkey PRIMARY KEY (id);


--
-- Name: idx_user_login_events_logged_in_at; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_user_login_events_logged_in_at ON public.user_login_events USING btree (logged_in_at DESC);


--
-- Name: idx_user_login_events_user_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_user_login_events_user_time ON public.user_login_events USING btree (user_id, logged_in_at DESC);


--
-- Name: user_login_events user_login_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_login_events
    ADD CONSTRAINT user_login_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict kHC5qUXzt7ZxiHXCahp1qQOKaUy2l7Hqx5G8psgRGFTj7M9SfSjOeoTsrq8MQK6

