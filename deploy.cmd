call npm run build || exit /b 1
ssh remote_server "rm -rf /srv/velo/new" || exit /b 1
scp -r dist remote_server:/srv/velo/new || exit /b 1
ssh remote_server "chmod -R 755 /srv/velo/new && rm -rf /srv/velo/current && mv /srv/velo/new /srv/velo/current" || exit /b 1

echo Deployed
