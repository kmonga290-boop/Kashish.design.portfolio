@echo off
echo Copying all portfolio media assets into local ./assets folder...
mkdir "assets\mask_frames" 2>nul
mkdir "assets\video" 2>nul
mkdir "assets\images" 2>nul
xcopy /Y /Q "d:\Portfolio Website\mask_frames_30fps_high_quality_jpg\mask_frames_30fps_high_quality_jpg\*.jpg" "assets\mask_frames\"
copy /Y "d:\Portfolio Website\character hlo gesture.mp4" "assets\video\hello-gesture.mp4"
copy /Y "C:\Users\Lenovo\.gemini\antigravity\brain\136f531e-23e0-47dd-8d30-7ce761d6888c\.user_uploaded\media_1796219709213_fca1bf90.png" "assets\images\spidey-hand.png"
copy /Y "C:\Users\Lenovo\.gemini\antigravity\brain\136f531e-23e0-47dd-8d30-7ce761d6888c\.user_uploaded\media_1796222170821_6beee2c3.png" "assets\images\spider-emblem.png"
copy /Y "C:\Users\Lenovo\.gemini\antigravity\brain\136f531e-23e0-47dd-8d30-7ce761d6888c\.user_uploaded\media_1796447246384_6b98a65c.png" "assets\images\spidey-mask-card.png"
echo Done! All assets are bundled inside .\assets\
pause
