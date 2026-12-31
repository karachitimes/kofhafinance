# Scooty Log

App GitHub Pages se chalti hai, data aapki Google Sheet mein rehta hai.

## Server (ek dafa)
1. Sheet mein Extensions → Apps Script. `Code.gs` ka text paste karein. `Index` file ki zaroorat nahi.
2. `setup` Run karein. `Users` tab mein `admin` aur uska password aa jayega.
3. Deploy → Manage deployments → Edit → Version: New version, Execute as: Me, Who has access: **Anyone** → Deploy. `/exec` link copy karein.

## Login banana
`Users` tab mein nayi row: Username, naya password (6+ harf), Role (`admin` ya `entry`).
Pehli login par password mit jata hai aur sirf hash rehta hai. Password badalna ho to naya likh dein. Login band karna ho to row delete karein.

- `admin`: entry, edit, delete, setup
- `entry`: nayi entry, purani entry ka edit, aur reports (delete aur setup nahi)

## App
`config.js` mein `/exec` link likhne se login par link nahi poochega.
Is folder ki file badlein to `sw.js` mein `V` barhayein.
