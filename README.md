# Project 
My project will focus on mapping preschool & elementary level schools and their neaby assets, such as; recreational facilities, parcs, and potentually after school care.
link:https://celini26.github.io/Geog464Project/site/

## MVP Presentation
In the MVP my map will show all the chosen schools as points, once the user clicks on one point a pop-up will apear with its name, website and the three closest recreational facilities. It will show the distance of the school to the facilities. additionally the interaction will include a dotted green line connecting the school to the facilities. What my MVP will not do is show the opening hours or live occupation level of the recreational facilities. it will also not provide a ranking of the quality of school or recreational facility, the only ranking it provides is the proximity of school to recrational facility. 

# My next move
I will additionally include the green spaces as in my original plan, i will customise the website much more for the user to have more freedom in what is shown. e.g. a user would like to see a school with a soccer field but also a parc nearby. 

## MY DATA FOR THE MVP
Schools: https://open.canada.ca/data/dataset/2d3b5cf8-b347-49c7-ad3b-bd6a9c15e443/resource/dbf9ddad-a6df-46a2-b50f-b11b5aea9200 
    original title: Location of educational institutions in the school network in Quebec - Public schools
    licensed under CC-BY 4.0
    Portal: Données Québec and mirrored on the federal Open Government Portal
filtered: [](data/schools_json_final.geojson)
What I changed: I extracted only elementary and preschool level schools into my fintered geojson, which were located on the island of montreal. this i confirmed by checking the Postal codes of the schools

Recreational sites: https://donnees.montreal.ca/dataset/installations-recreatives-sportives-et-culturelles/resource/1c239e86-8b36-476c-bd51-91a3cd20f687 
    original title: Outdoor recreational, sports and cultural facilities 
    licensed under CC-BY 4.0
    portal: Ville de Montréal
filtered: [](data/recreation_filtered.geojson)
What I changed: I removed adult sporting facilities, as well as outdoor spaces which did not offer a specific activity

# AI Use
Ai was used to receive certain code to produce the html as well as the script.js. the AI used was the free version of Claude. However, most credits have to be given to the TAs and my tutor which both helped me alot to understand this project and find code to realise my first action for my MVP. 

# A3 card
## A3 feature: Filter by school type and recreation type

For A3 I will add a filter panel behind an icon, so that my reader can choose which school types are shown and which recreation types count as "closest".
It has depth because it responds to the reader and recalculates the three nearest recreation sites and their distances after each change.
I will know it works when unticking a recreation type changes the list in the school's popup and the green lines on the map.
My edge case is unticking every recreation type.

## Tests
Test 1. I tick a recreational site in the filter, then click a school, i put in a distance.
 Expected: Once i press on a school the popup lists the three nearest sites of the types still ticked (no "Sportif"), each with a distance in metres, and green lines go to those sites. it will not show anything but the school location if nothing is selected in sites.
Test 2. I click a second school after the first one.
 Expected: the first school's green lines disappear, and only the second school's lines show.
Test 3. I search a false name in the search bar.
 Expected: there will be an error message in the pop up explaingn that there is a spelling error

 First test run:
 - All checks passed --> however, it is not user friendly i will have to change it

 - In Lab 7: Passed all tests


 ## Pre-flight report (Lab 7)
| Check | Result | What I did |
| --- | --- | --- |
| 1. Cold start | pass 
| 2. Read every label | pass 
| 3. Ask twice | pass 
| 4. The edge | pass 
| 5. The data does not come | pass | add a text for the data to not show F(12)
| 6. On a phone (size view and my phone) | pass 
| 7. Mouse in my pocket | pass 
| 8. Accessibility audit | somewhat pass | change the criteria for the name searching 

## Part 3: what I found, and one fix
Evidence: Round 2: the user finds the usage confusing and finds the lack of guided instructions difficult to navigate the features
Severity: 3
My change: I will include a title page forcing the user to first read a short manual before using the map
Recheck: my roomate, which is not in the class checked it, and found the feature helpful. They understood the map immediately and were able to use the filters. 

## features explained
the new feature required changes in the html, js and css. In the html the info panel is no longer hidden at the start, a dark backdrop layer is added, and the panel has a Start button. in the js file a short block at the end closes the welcome message when the button is pressed. in css some new rules at the end of the file to centre the box and draw the dark layer.

## AI disclosure
For A3 claude.ai was used to mainly help me with html and script.js. The process was mostly that i would ask it on how to create certain features, such as the walking distance, the popups and the filter. it would give me the code, i would run it and then edit it based on useability and legebility of the code, in some instances it returned code to me which was too long and complicated and had an easier alternative. 

# What my map remembers
My map is able to remember a chosen feature, here a school, safe it in a seperate list in a box on the upper right. when klicked on the school name on the list, it brings you to the school position and pop-up.
