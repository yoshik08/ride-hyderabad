// All characters and stories are fictional. No player needs to enter a
// building. School deliveries are untimed and end on the public road.
import type { Job, Stop } from '../../game/jobs.ts'

const drop = (at: string, task: string): Stop => ({ at, task, how:'drop' })
const pass = (at: string, task: string): Stop => ({ at, task, how:'pass' })
const photo = (at: string, look: number, task: string): Stop => ({ at, look, task, how:'photo' })
export const MIYAPUR_JOBS: readonly Job[] = [
  {
    id:'science-fair', kind:'heritage', from:'community', who:'Anjali', title:'Saturn on the back seat',
    ask:'My solar system won’t fit in the auto. Can you take it to MDAV for the science fair? Go easy on the bumps. Saturn is held together with glue.',
    to:[drop('mdav','Stop beside the MDAV gate with the model')],
    done:'Anjali gave Pluto a second chance. See the nine planets in MDAV views.', fail:'Saturn lost a ring. Anjali is reaching for the glue.',
    say:'careful', thanks:'great', sorry:'okTe', slack:0, hours:[7.25,10.5], pay:[65,18,40],
    rules:{ icon:'book', name:'Science fair', spill:{ label:'Model', ease:1.06, keep:.56 }, wind:9.5 },
  },
  {
    id:'paper-route', kind:'heritage', from:'mdav', who:'Sujatha', title:'The travelling library',
    ask:'We’re lending books to the colony parks. Take the comics to Park 2 and the detective stories to Subba Rao Park.',
    to:[drop('mrwa','Deliver the comics at MRWA Park 2'),drop('subba-rao','Leave the mysteries at Subba Rao Park')],
    done:'One detective story is already missing. It’s in your front basket.', fail:'Sujatha saved your page.',
    say:'careful', thanks:'thanksTe', sorry:'again', slack:0, pay:[55,28,30],
  },
  {
    id:'dav-reunion', kind:'photo', from:'mrwa', who:'Arun', title:'Class of ’08',
    ask:'Our old class group went quiet. Get a picture of the MDAV sign from the lane. That’ll wake them up.',
    to:[photo('mdav',267,'Face west towards the MDAV school gate')],
    done:'Forty-three unread messages. Someone still has the class photo.', fail:'The group can wait.',
    say:'morning', thanks:'nice', sorry:'again', slack:0, hours:[8,11], pay:[70,22,20],
  },
  {
    id:'courtyard-colours', kind:'flowers', from:'sri-lakshmi', who:'Usha', title:'A basket of marigolds',
    ask:'The community hall needs yellow and orange flowers for the rangoli. Let the petals stay on the flowers.',
    to:[drop('community','Bring the basket to the community centre')],
    done:'Usha saved the brightest flower for your handlebar.', fail:'There’s a yellow trail all the way from the temple.',
    say:'flowers', thanks:'thanksTe', sorry:'okTe', slack:1.8, hours:[6.5,10], pay:[70,31,45],
  },
  {
    id:'extra-chutney', kind:'tiffin', from:'x-stop', who:'Madhavi', title:'The extra chutney',
    ask:'Pesarattu for the projectionist at Sai Ranga. I’ve put ginger chutney in a second box. Keep both lids on.',
    to:[drop('sai-ranga','Deliver breakfast at Sai Ranga')],
    done:'He sent a ticket for the matinee. You can smell the ginger from here.', fail:'The chutney got a solo screening.',
    say:'hotFood', thanks:'nice', sorry:'okTe', slack:1.82, hours:[7,11], pay:[60,26,35],
  },
  {
    id:'idli-morning', kind:'tiffin', from:'miyapur-stop', who:'Fatima', title:'Steel tiffin, red lid',
    ask:'One idli parcel for my sister at Cine Town, one for the walkers at FCI Colony Park. The sambar goes with the red lid.',
    to:[drop('cine-town','Hand over the first tiffin at Cine Town'),drop('fci','Take the red lid to FCI Colony Park')],
    done:'Both boxes came back clean. The walkers want the recipe.', fail:'Sambar on the seat again. Sit in the sun for a minute.',
    say:'hotKhana', thanks:'thanksHi', sorry:'noTension', slack:1.85, hours:[6.7,10], pay:[70,29,40],
  },
  {
    id:'last-train', kind:'metro', from:'sai-ranga', who:'Sana', title:'One more trailer',
    ask:'I stayed for the credits. Get me to Miyapur Metro before my train leaves.',
    to:[drop('miyapur-metro','Stop by the station entrance')],
    done:'She made the train. Her brother just texted to ask how it ends.', fail:'The doors shut. The night bus will do.',
    say:'train', thanks:'wow', sorry:'okHi', slack:1.58, hours:[20.2,21], until:21.7, pay:[60,33,55],
  },
  {
    id:'flask', kind:'chai', from:'miyapur-metro', who:'Yusuf', title:'Chai under the tracks',
    ask:'Two cutting chais to the bus stop near X Roads. The lids? We ran out at six.',
    to:[drop('x-stop','Pour two chais at the X Road bus stop')],
    done:'Two full cups. Yusuf wants to hire your suspension.', fail:'More chai on the footboard than in the glasses.',
    say:'hotChai', thanks:'thanksHi', sorry:'slower', slack:1.95, hours:[17.5,20], pay:[50,29,46],
  },
  {
    id:'lights-up', kind:'chai', from:'cine-town', who:'Kavya', title:'Interval chai',
    ask:'The usher at Sai Ranga thinks our tea is better. Don’t let it go cold before he tastes it.',
    to:[drop('sai-ranga','Hand over the tea at Sai Ranga')],
    done:'He took one sip and ordered six more.', fail:'Next interval in an hour. We’ll try again.',
    say:'coldChai', thanks:'great', sorry:'okTe', slack:1.83, hours:[15,19], pay:[55,28,44],
  },
  {
    id:'changeover', kind:'card', from:'allwyn', who:'Harish', title:'Blue card in a red wallet',
    ask:'My friend is at the metro. His travel card is here in my pocket. Please save him another trip to Allwyn.',
    to:[drop('miyapur-metro','Bring the card to Miyapur Metro')],
    done:'He’s through the gates. He waved from the platform.', fail:'He bought a ticket this time.',
    say:'forgot', thanks:'thanksTe', sorry:'okTe', slack:1.61, pay:[70,26,38],
  },
  {
    id:'dos-box', kind:'medicine', from:'hig-park', who:'Lata', title:'A careful errand',
    ask:'My aunt left her medicine bag on our park bench. Can you return it to her at Allwyn? Mind the little glass bottles.',
    to:[drop('allwyn','Return the bag at Allwyn Cross Roads')],
    done:'The bottles are safe. She’s tied a bright ribbon to the bag now.', fail:'A bottle cracked. Lata is coming to help.',
    say:'careful', thanks:'thanksTe', sorry:'okTe', slack:1.95, pay:[75,26,30],
  },
  {
    id:'second-left', kind:'escort', from:'miyapur-x', who:'Rafi', title:'Left at the next left',
    ask:'My directions say “just beside the lake”. Which lake? Show me the way to Cine Town. Keep my auto in your mirror.',
    to:[drop('cine-town','Guide Rafi to Cine Town Lane')],
    done:'Rafi’s passenger is still explaining the shortcut.', fail:'Rafi lost sight of you at the last turn.',
    say:'lost', thanks:'thanksHi', sorry:'noTension', slack:0, pay:[65,30,46],
  },
  {
    id:'lake-loop', kind:'cycles', from:'fci', who:'Asha', title:'Sunday bicycles',
    ask:'Two bikes at Patel Cheruvu and two at HIG Park. I’ve got four new bells and no spanner. Can you make the rounds?',
    to:[drop('patel','Fit the first pair of bells by Patel Cheruvu'),drop('hig-park','The second pair goes to HIG Park')],
    done:'Four bells. The colony is awake.', fail:'Asha has kept a spanner ready for next time.',
    say:'wheels', thanks:'nice', sorry:'again', slack:1.94, hours:[7,10], pay:[75,26,45],
  },
  {
    id:'sunrise-65', kind:'sunrise', from:'patel', who:'Narasimha', title:'First light on the Red Line',
    ask:'Follow the highway east while the sky changes colour. I’ll meet you for breakfast under the metro.',
    to:[pass('miyapur-stop','Pass the Miyapur bus stop'),pass('miyapur-x','Cross Miyapur X Roads'),drop('miyapur-metro','Watch the first light from Miyapur Metro')],
    done:'The tracks caught the sun before the street did. Breakfast is on me.', fail:'The sun will come round again.',
    say:'morning', thanks:'great', sorry:'again', slack:0, hours:[5.55,5.8], until:7.15, pay:[65,30,27],
  },
  {
    id:'three-lakes', kind:'heritage', from:'miyapur-cheruvu', who:'Indira', title:'Three cheruvus',
    ask:'My grandfather used the lakes as directions. Will you trace his route from Miyapur Cheruvu to Patel and then Hafeezpet?',
    to:[drop('patel','Take in the view at Patel Cheruvu'),drop('hafeezpet-lake','Find the road by Hafeezpet Cheruvu')],
    done:'Three lakes in one ride. The map he drew on a napkin actually worked.', fail:'Keep the napkin for next time.',
    say:'stories', thanks:'wow', sorry:'again', slack:0, hours:[15.6,16.1], until:17.72, pay:[90,24,40],
  },
  {
    id:'rain-on-tin', kind:'rain', from:'hafeezpet-lake', who:'Vasu', title:'Mirchi before the rain',
    ask:'Mirchi bajjis for the cricket team at Subba Rao Park. The match is off but they’re still hungry.',
    to:[drop('subba-rao','Get the bajjis to Subba Rao Park')],
    done:'The umpire got the biggest one. Nobody appealed.', fail:'The paper bag soaked through.',
    say:'rain', thanks:'thanksTe', sorry:'okTe', rain:.86, slack:2, hours:[15,18], pay:[65,31,48],
  },
  {
    id:'concert', kind:'escort', from:'calvary', who:'Joel', title:'The tallest passenger',
    ask:'A double bass is taking up most of my auto. Can I follow you to the community centre? Take the bends gently.',
    to:[drop('community','Lead the auto to the community centre')],
    done:'The musician is here in one piece. So is the bass.', fail:'Joel is back at the last turn.',
    say:'easy', thanks:'great', sorry:'again', slack:0, pay:[90,27,40],
  },
  {
    id:'two-screens', kind:'heritage', from:'pochamma', who:'Gita', title:'Double feature',
    ask:'I found a box of old movie posters. Help me drop them at both cinemas before the evening shows.',
    to:[drop('sai-ranga','Leave the first roll at Sai Ranga'),drop('cine-town','Drop the second roll on Cine Town Lane')],
    done:'There’s a handwritten review on the back of every poster.', fail:'Save the posters for the morning.',
    say:'stories', thanks:'thanksTe', sorry:'again', slack:1.82, hours:[16.2,17.2], until:18.4, pay:[65,30,42],
  },
  {
    id:'after-school', kind:'rain', from:'subba-rao', who:'Deepa', title:'One more over',
    ask:'The rain just started and the park is empty. Take these bajjis to the community centre before the team gets there.',
    to:[drop('community','Drop off the warm parcel at the hall')],
    done:'They moved the match indoors. Someone found a foam ball.', fail:'The rain got the better of us today.',
    say:'rain', thanks:'nice', sorry:'okTe', rain:.67, slack:1.92, hours:[15.1,17.6], pay:[70,27,35],
  },
]
