// A free-practice room. Keep it outside the race sequence and map codec.
// Coordinates are the top of each solid. All distances are in metres.
function block(type,x,y,z,w,d){return {type,x,y,z,w,d}}

export const training={
  name:'Тестовая комната с платформами',training:true,theme:1,
  bounds:{minX:-16,maxX:24,minZ:-60,maxZ:10,height:16},
  platforms:[
    block('start',0,1,0,2.2,16),
    block('floor',4,0,-25,40,70),
    // Introductory run. A jump straight ahead gets the runner onto the left wall.
    block('wall',-1.7,7,-16.5,1.2,29),
    block('deck',1.25,1.5,-26,4.5,8),
    block('deck',3.75,2.5,-37.5,5.5,11),
    block('wall',7.2,8,-30,1.2,36),
    block('deck',4,3.5,-50.5,5,9),
    // Parallel walls, a wide turn and a return lane.
    block('wall',12.8,7,-35,1.2,30),
    block('deck',10,1.5,-51,4,10),
    block('deck',10,2,-17,4,10),
    block('deck',16.25,3,-41,5.5,18),
    block('deck',18,1.5,-28,5,5),
    block('deck',18,1,-20,5,7),
    block('wall',17.5,6,-8,13,1.2),
    block('deck',16,1.5,-4,8,4),
    block('deck',8,1,1,6,5),
    // Shorter jumps form a staircase to the high lane on the left.
    block('deck',-5,1,2,4,5),
    block('deck',-10,2,-3,5,5),
    block('deck',-10,3.5,-10,5,6),
    block('deck',-10,5,-23,5,16),
    block('wall',-6.5,9,-32,1,34),
    block('deck',-10,5.5,-45,5,10),
    block('deck',-6,4.5,-55,10,5)
  ]
}
