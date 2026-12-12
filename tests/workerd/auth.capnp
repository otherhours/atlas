using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [(name = "atlas-auth-test", worker = (
    compatibilityDate = "2026-11-04",
    modules = [
      (name = "auth.mjs", esModule = embed "auth.mjs"),
      (name = "atlas.mjs", esModule = embed "../../dist-live-pages/_worker.js")
    ],
    globalOutbound = "atlas-auth-test"
  ))]
);
