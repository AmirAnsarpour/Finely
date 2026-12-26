-- Keep existing Data API schemas available and add Finely's isolated API surface.
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, finely';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
