Put the source files here for `npm run build-medicines`. Git ignores everything in this folder except this note.

1. `janaushadhi.pdf`: the Jan Aushadhi product list, https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/feb/doc202626781701.pdf
   Turn it into text on a Mac: `osascript -l JavaScript scripts/janaushadhi-text.jxa.js "$PWD/data/janaushadhi.pdf" "$PWD/data/janaushadhi.txt"`. Other PDF tools may run its rows together.
2. `updated_indian_medicine_data.csv`: from the DATA folder of https://github.com/junioralive/Indian-Medicine-Dataset (MIT licence). It doesn't say where its data came from, so its names are only ever "Listed".
   Don't use `indian_medicine_data.csv`: it stops at two ingredients and hides the third.

Only the result, `public/medicines.json`, is committed.
