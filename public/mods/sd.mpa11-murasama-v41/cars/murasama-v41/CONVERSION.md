# Murasama 2011 - 4.1TEST: converted from Speed Dreams

- Source: https://forge.a-lec.org/speed-dreams/mpa11-murasama-v41/src/commit/3d425d2ecd7ca3c306aab0e981254b62f4e48a38
- Authors: W-E-C, JJSCA (Julien Schaffo)
- Licence: Free Art License 1.3, GNU GPL 2.0 or later (from Speed Dreams' official asset list: the car's folder has no licence file)
- Physics: a patch on the `f12026-car` model (its category MPA11 is f1 (f12026-car); nearest in mass, power and weight split).
- Sound: its own engine sample (mpa11-v8.wav), resampled to Speed Dreams' pitch at each rpm of the bank (rpm scale 0.78: the sample's own pitch at 7346 rpm), at Speed Dreams' loudness on and off throttle

## Aero

Speed Dreams' downforce at rest height (N per (m/s)²): front 0.699, rear 2.090; drag 0.670.
Driven in the game's simulation after the fit: front 0.700, rear 2.087; drag 0.670.

## Driven headless

- Top speed 297 km/h, 0–100 km/h in 4.0 s, stopping from 100 km/h in 26.1 m.


## Mapping

| Speed Dreams | Profile | Value |
| --- | --- | --- |
| Car/mass | `config.chassis.totalMassKg` | 796 |
| Car/front-rear weight repartition | `config.chassis.frontWeightFraction` | 0.415 |
| Front Axle/xpos − Rear Axle/xpos | `config.chassis.wheelbase` | 3.099 |
| Front Left − Front Right Wheel/ypos | `config.chassis.trackWidthFront` | 1.6316 |
| Rear Left − Rear Right Wheel/ypos | `config.chassis.trackWidthRear` | 1.5788 |
| Car/GC height + ride heights (weighted by the front share) | `config.chassis.cgHeight` | 0.24551 |
| Car/mass, mass repartition coefficient, body length/width/height (simuv5's box) | `config.chassis.inertia` | {"roll":278.06,"pitch":1232.7,"yaw":1381.9} |
| Front wheels/mass | `config.chassis.unsprungMassFront` | 14.3 |
| Rear wheels/mass | `config.chassis.unsprungMassRear` | 20.4 |
| Front wheels/inertia + Front Axle/inertia ÷ 2 | `config.chassis.wheelInertiaFront` | 0.9528 |
| Rear wheels/inertia + Rear Axle/inertia ÷ 2 | `config.chassis.wheelInertiaRear` | 1.654 |
| Steer/steer lock | `config.chassis.maxRoadWheelDeg` | 25 |
| Front wheels/camber (the garage's range, to hold it) | `frontCamberRange` | [-3.6,0] |
| Rear wheels/camber (the garage's range, to hold it) | `rearCamberRange` | [-2,0] |
| Engine/data points (rpm, Tq): crank power = Tq × ω | `config.engine.powerCurve` | [43 points] |
| Engine/tickover | `config.engine.idleRpm` | 3500 |
| Engine/inertia | `config.engine.inertia` | 0.08 |
| Engine/brake linear coefficient × ω + brake coefficient × max torque | `config.engine.coastCurve` | [[0,0],[2060,0],[4120,31.889],[6180,37.714],[8240,43.538],[10300,49.363]] |
| Engine/data points (the full torque at once: simuv5 has no turbo lag) | `config.engine.turbo.spoolUpS` | 0.01 |
| Engine/data points (the full torque at once: simuv5 has no turbo lag) | `config.engine.turbo.spoolDownS` | 0.01 |
| Engine/turbo (the telemetry's boost; the torque curve already holds it) | `turbo` | false |
| Engine/fuel cons factor (at peak power) | `fuelLPerS1000Rpm` | 0.0066445 |
| Gearbox/gears/1…n/ratio | `config.gearbox.ratios` | [2.6,1.82,1.386,1.055,0.889,0.775] |
| Gearbox/gears/r/ratio | `config.gearbox.reverse` | 2 |
| Rear Differential/ratio | `config.gearbox.finalDrive` | 5.7014 |
| Gearbox/gears/*/efficiency × the differential's efficiency | `config.gearbox.efficiency` | 0.89459 |
| Gearbox/shift time | `config.gearbox.shiftTimeS` | 0.16 |
| Gearbox/shift time (no drive through a change) | `config.gearbox.shiftTorqueFraction` | 0 |
| Engine/revs limiter | `config.gearbox.gears.redline_rpm` | 10300 |
| Engine/data points, Gearbox/gears (where the next gear pulls harder) | `config.gearbox.gears.upshift_rpm` | 10150 |
| the up-shift point × the mean gear step | `config.gearbox.gears.downshift_rpm` | 7667.7 |
| Engine/revs limiter, tickover (the base's bite as a share) | `config.clutch.biteRpm` | 3600 |
| Engine/revs limiter, tickover (the base's lock as a share) | `config.clutch.lockRpm` | 4100 |
| Rear Differential/type LIMITED SLIP, max slip bias | `config.differential.settings.power` | 0.5 |
| Rear Differential/type LIMITED SLIP, coast max slip bias | `config.differential.settings.coast` | 0 |
| Rear Differential/type LIMITED SLIP | `config.differential.settings.preload` | 0 |
| Brake System/max pressure × (disk diameter / 2 × piston area × mu) of a front and a rear wheel | `config.brakes.maxTorqueNm` | 5137 |
| Brake System/front-rear brake repartition and the discs (front wheel's share) | `config.brakes.front_bias` | 0.56 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.front` | {"width":0.305,"radius":0.3309,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rear` | {"width":0.415,"radius":0.3536,"rimRadius":0.2286} |
| Wheels/Compounds/soft/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/soft/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.friction_limit_angle` | 15.517 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.slip_ratio_limit` | 0.26753 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.longStiffnessMult` | 1.0378 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.falloff_level` | 0.935 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.falloff_slope` | 0.95923 |
| Wheels/Compounds/soft/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/soft/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.friction_limit_angle` | 15.517 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.front` | {"width":0.305,"radius":0.3309,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rear` | {"width":0.415,"radius":0.3536,"rimRadius":0.2286} |
| Wheels/Compounds/medium/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/medium/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.friction_limit_angle` | 15.517 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.slip_ratio_limit` | 0.26753 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.longStiffnessMult` | 1.0378 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.falloff_level` | 0.935 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.falloff_slope` | 0.95923 |
| Wheels/Compounds/medium/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/medium/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.friction_limit_angle` | 15.517 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.front` | {"width":0.305,"radius":0.3309,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rear` | {"width":0.415,"radius":0.3536,"rimRadius":0.2286} |
| Wheels/Compounds/hard/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/hard/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.friction_limit_angle` | 15.517 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.slip_ratio_limit` | 0.26753 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.longStiffnessMult` | 1.0378 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.falloff_level` | 0.935 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.falloff_slope` | 0.95923 |
| Wheels/Compounds/hard/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/hard/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.friction_limit_angle` | 15.517 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.front` | {"width":0.305,"radius":0.3309,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rear` | {"width":0.415,"radius":0.3536,"rimRadius":0.2286} |
| Wheels/Compounds/wet/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/wet/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.friction_limit_angle` | 15.517 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.slip_ratio_limit` | 0.26753 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.longStiffnessMult` | 1.0378 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.falloff_level` | 0.935 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.falloff_slope` | 0.95923 |
| Wheels/Compounds/wet/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/wet/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.friction_limit_angle` | 15.517 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.front` | {"width":0.305,"radius":0.3309,"rimRadius":0.2159} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rear` | {"width":0.415,"radius":0.3536,"rimRadius":0.2286} |
| Wheels/Compounds/extrem wet/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/extrem wet/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.friction_limit_angle` | 15.517 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.slip_ratio_limit` | 0.26753 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.longStiffnessMult` | 1.0378 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.falloff_level` | 0.935 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.falloff_slope` | 0.95923 |
| Wheels/Compounds/extrem wet/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/Compounds/extrem wet/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.friction_limit_angle` | 15.517 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Front suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.front.springs.wheel_rate` | 42000 |
| Front suspensions (no helper spring) | `config.suspensions.front.springs.helper_rate` | 0 |
| Front Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.front.arb` | 35000 |
| Front wheels/camber | `config.suspensions.front.staticCamber` | -0.65 |
| Front wheels/ride height − Front suspensions/packers | `config.suspensions.front.bumpStop.range` | 0.06 |
| Front suspensions/suspension course − ride height | `config.suspensions.front.droopTravel` | 0.038 |
| Front suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.front.base` | {"slow_bump":3800,"slow_rebound":7600,"fast_bump":1900,"fast_rebound":3800} |
| Front suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastThresholdMs` | 0.2 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.front.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.front.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.front.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Rear suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.rear.springs.wheel_rate` | 22000 |
| Rear suspensions (no helper spring) | `config.suspensions.rear.springs.helper_rate` | 0 |
| Rear Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.rear.arb` | 16000 |
| Rear wheels/camber | `config.suspensions.rear.staticCamber` | 0 |
| Rear wheels/ride height − Rear suspensions/packers | `config.suspensions.rear.bumpStop.range` | 0.067 |
| Rear suspensions/suspension course − ride height | `config.suspensions.rear.droopTravel` | 0.032 |
| Rear suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.rear.base` | {"slow_bump":3200,"slow_rebound":6400,"fast_bump":1600,"fast_rebound":3200} |
| Rear suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastThresholdMs` | 0.2 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.rear.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.rear.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.rear.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Front wheels/ride height | `config.aero.front_target_height` | 0.062 |
| Rear wheels/ride height | `config.aero.rear_target_height` | 0.068 |
| Car/GC height (the floor is the reference plane) | `config.aero.floorOffsetY` | -0.18 |
| Car/GC height (the plank moves with the floor) | `config.aero.plank.y` | -0.152 |
| Car/GC height (the pickups move with the floor) | `config.aero.rhMap.frontPickupY` | -0.18 |
| Car/GC height (the pickups move with the floor) | `config.aero.rhMap.rearPickupY` | -0.156 |
| (no active aero in Speed Dreams) | `config.aero.rhMap.activeAero` | {"dClAFront":0,"dClARear":0,"dCdA":0} |
| (no hybrid in Speed Dreams) | `hasErs` | false |
| (no hybrid in Speed Dreams) | `config.ers.ERS_MAX_DEPLOY` | 0 |
| (no hybrid in Speed Dreams) | `config.ers.maxHarvestW` | 0 |
| (no hybrid in Speed Dreams: an empty store) | `config.ers.ERS_MAX_CHARGE` | 1 |
| (no hybrid in Speed Dreams) | `config.ers.topGearLiftHarvestW` | 0 |
| (no DRS in Speed Dreams) | `hasDrs` | false |
| Wheels/mu at the static loads (1.84 against the base's 2.06) | `padLateralMu` | 1.564 |
| Wheels/mu at the static loads (the braking guide's grip) | `braking.lowG` | 1.4299 |

## Not carried

- Front Heave Spring: the base's heave element kept
- Rear Heave Spring: the base's heave element kept
- Wheels/pressure, temperatures, hysteresis, wear, cooling factors: Speed Dreams' own heat and wear model; the base's tyre heat, wear and pressure model is kept
- Wheels/camber's grip term (1 + 0.05 sin(−18 × camber)): the base's camber model applies
- Brakes/inertia, Clutch/inertia, Drivetrain/inertia: unused or lost in simuv5
- Engine/turbo rpm, turbo factor, turbo lag, capacity, cylinders: unused by simuv5 (the sound's turbo only)
- Front & Rear Axle/roll center height: unused by simuv5 (its roll centre is the ground); the base's suspension geometry is kept
- Car/fuel tank, initial fuel: the base's fuel model and tank
- Features/enable abs, enable tcl, enable esp: the base's driver aids
