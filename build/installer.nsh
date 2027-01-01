!macro customInstall
  # Always refresh per-user Desktop and Start Menu shortcuts to target the exact
  # executable just installed/updated in $INSTDIR instead of any stale older copy.
  CreateShortCut "$DESKTOP\MSK Logistics ERP.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  CreateShortCut "$SMPROGRAMS\MSK Logistics ERP.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  ${if} ${isUpdated}
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${endif}
!macroend
