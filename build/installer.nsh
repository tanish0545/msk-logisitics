!macro customInstall
  ${if} ${isUpdated}
    # Always relaunch the exact executable just updated inside $INSTDIR
    # rather than a stale Start Menu shortcut pointing at an older copy.
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${endif}
!macroend
